import { initTestDb, makeBoard, makePost, seedBoards, seedPosts, type TestDb } from "@test/support/db";
import type { SyncSource } from "@/sources/types";
import type { ResponseBoard, ResponsePost } from "@/sources/contracts";
import { getFullThreads, getFullThreadsV2 } from "@/modules/sync/getFullThreads";
import { createSyncService } from "@/modules/sync/createSyncService";
import { processBoards } from "@/modules/sync/processors/processBoards";
import { processPosts } from "@/modules/sync/processors/processPosts";
import { ensureThreadDir } from "@/core/media/storage";
import { MediaType } from "@umechan/shared";
import createFastify, { type FastifyInstance } from "fastify";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

const makeStubSource = (params: {
  boards: ResponseBoard[];
  threadsByTag: Record<string, ResponsePost[]>;
  fullThreads: Map<number, ResponsePost>;
}): { source: SyncSource; calls: { boardsList: number; threadsList: Array<{ tag: string; offset: number; limit: number }>; threadPosts: number[] } } => {
  const calls = {
    boardsList: 0,
    threadsList: [] as Array<{ tag: string; offset: number; limit: number }>,
    threadPosts: [] as number[],
  };

  const source: SyncSource = {
    getBoardsList: async () => {
      calls.boardsList += 1;
      return params.boards;
    },
    getThreadsList: async ({ tag, offset, limit }) => {
      calls.threadsList.push({ tag, offset, limit });
      const all = params.threadsByTag[tag] ?? [];
      return all.slice(offset, offset + limit);
    },
    getThreadPostsList: async ({ threadId }) => {
      calls.threadPosts.push(threadId);
      const thread = params.fullThreads.get(threadId);
      if (!thread) {
        throw new Error(`stub source: no full thread ${threadId}`);
      }
      return thread;
    },
  };

  return { source, calls };
};

const buildDataset = (techThreadCount: number) => {
  const boards: ResponseBoard[] = [
    { id: 1, tag: "tech", name: "Tech", is_public: true },
    { id: 2, tag: "small", name: "Small", is_public: true },
  ];

  const threadsByTag: Record<string, ResponsePost[]> = { tech: [], small: [] };
  const fullThreads = new Map<number, ResponsePost>();

  for (let i = 0; i < techThreadCount; i++) {
    const id = 1000 + i;
    const short = makePost(id, 1);
    threadsByTag.tech.push(short);
    fullThreads.set(
      id,
      makePost(id, 1, {
        replies: [makePost(id + 1, 1, { parent_id: id }), makePost(id + 2, 1, { parent_id: id })],
      }),
    );
  }

  const smallId = 2000;
  threadsByTag.small.push(makePost(smallId, 2));
  fullThreads.set(smallId, makePost(smallId, 2, { replies: [makePost(smallId + 1, 2, { parent_id: smallId })] }));

  return { boards, threadsByTag, fullThreads };
};

describe("sync: getFullThreads", () => {
  it("fetches boards, paginates indexes and fetches full threads", async () => {
    const dataset = buildDataset(25);
    const { source, calls } = makeStubSource(dataset);

    const result = await getFullThreads(source);

    assert.equal(result.boards.length, 2);
    assert.equal(result.fullThreads.length, 26);
    assert.equal(calls.threadPosts.length, 26);

    for (const thread of result.fullThreads) {
      assert.ok(thread.replies.length > 0, `thread ${thread.id} should have replies`);
    }

    // pagination: page size is FETCH_ENTITIES_FROM_API_BASE_LIMIT=10
    const techIndexCalls = calls.threadsList.filter((call) => call.tag === "tech");
    assert.ok(techIndexCalls.length >= 3, "25 threads with limit 10 need at least 3 pages");
    assert.deepEqual(
      techIndexCalls.map((call) => call.offset),
      [0, 10, 20],
    );
  });
});

describe("sync: getFullThreadsV2", () => {
  it("persists incrementally via handlers", async () => {
    const dataset = buildDataset(3);
    const { source } = makeStubSource(dataset);

    const boardsSeen: ResponseBoard[] = [];
    const threadsSeen: number[] = [];

    await getFullThreadsV2(
      source,
      {
        onBoards: async (boards) => {
          boardsSeen.push(...boards);
        },
        onFullThread: async (thread) => {
          threadsSeen.push(thread.id);
        },
      },
      undefined,
    );

    assert.equal(boardsSeen.length, 2);
    assert.deepEqual(threadsSeen.sort((a, b) => a - b), [1000, 1001, 1002, 2000]);
  });

  it("skips unchanged threads when db is provided", async () => {
    const db = await initTestDb();
    const dataset = buildDataset(25);
    const { source, calls } = makeStubSource(dataset);

    // seed DB with boards and posts whose updatedAt matches the index updated_at
    await seedBoards(db, dataset.boards);
    await seedPosts(db, dataset.threadsByTag.tech);

    const fetched: number[] = [];
    await getFullThreadsV2(
      source,
      {
        onBoards: async () => undefined,
        onFullThread: async (thread) => {
          fetched.push(thread.id);
        },
      },
      db,
    );

    assert.deepEqual(fetched, [2000], "only the thread missing from db is re-fetched; unchanged tech threads are skipped");
    const techIndexCalls = calls.threadsList.filter((call) => call.tag === "tech");
    assert.equal(techIndexCalls.length, 1, "index pagination stops after a fully-synced page");
  });

  it("fetches threads whose content changed without an updated_at bump", async () => {
    const db = await initTestDb();
    const dataset = buildDataset(2);
    const { source } = makeStubSource(dataset);
    await seedBoards(db, dataset.boards);
    await seedPosts(db, dataset.threadsByTag.tech);

    // Upstream moderation rewrites the message but keeps updated_at unchanged,
    // so a bump-only filter would never re-fetch this thread.
    dataset.threadsByTag.tech[0].message = "Данные удалены по причине: Неприлично! 😡";

    const fetched: number[] = [];
    await getFullThreadsV2(
      source,
      {
        onBoards: async () => undefined,
        onFullThread: async (thread) => {
          fetched.push(thread.id);
        },
      },
      db,
    );

    assert.ok(fetched.includes(1000), "root content change must trigger a refetch even without a bump");
    assert.ok(!fetched.includes(1001), "unchanged thread must stay skipped");
  });

  it("fetches threads when an embedded reply changed without a bump", async () => {
    const db = await initTestDb();
    const board = makeBoard(1, "tech", "Tech");
    await seedBoards(db, [board]);

    const rootId = 1000;
    const replyId = 1001;
    // DB: root + reply with the original content.
    await seedPosts(db, [makePost(rootId, 1), makePost(replyId, 1, { parent_id: rootId })]);

    // Index: root unchanged, but the embedded reply was rewritten (moderation)
    // while its updated_at stayed the same.
    const indexThread = makePost(rootId, 1, {
      replies: [makePost(replyId, 1, { parent_id: rootId, message: "Данные удалены по причине: Неприлично!" })],
    });

    const { source, calls } = makeStubSource({
      boards: [board],
      threadsByTag: { tech: [indexThread] },
      fullThreads: new Map([[rootId, makePost(rootId, 1)]]),
    });

    await getFullThreadsV2(
      source,
      { onBoards: async () => undefined, onFullThread: async () => undefined },
      db,
    );

    assert.deepEqual(calls.threadPosts, [rootId], "embedded reply change must refetch the whole thread");
  });

  it("fetches threads when the index carries a reply not present in db", async () => {
    const db = await initTestDb();
    const board = makeBoard(17, "unseen-tech", "Tech");
    await seedBoards(db, [board]);

    // Unique id space: the shared per-process test db may still hold post 1001 from
    // an earlier test, so this test uses its own ids to guarantee the reply is absent.
    const rootId = 1700;
    const unseenReplyId = 1701;
    // DB: only the root. The reply was never stored (e.g. a sage reply that never
    // bumped the thread, so the bump-only filter would miss it).
    await seedPosts(db, [makePost(rootId, 17)]);

    const indexThread = makePost(rootId, 17, {
      replies: [makePost(unseenReplyId, 17, { parent_id: rootId })],
    });

    const { source, calls } = makeStubSource({
      boards: [board],
      threadsByTag: { "unseen-tech": [indexThread] },
      fullThreads: new Map([[rootId, makePost(rootId, 17)]]),
    });

    await getFullThreadsV2(
      source,
      { onBoards: async () => undefined, onFullThread: async () => undefined },
      db,
    );

    assert.deepEqual(calls.threadPosts, [rootId], "an unseen embedded reply must trigger a refetch");
  });

  it("deep mode sweeps the whole index and catches drift beyond the early-stop", async () => {
    const db = await initTestDb();
    const board = makeBoard(18, "deep-tech", "Tech");
    await seedBoards(db, [board]);

    // Page 0 (limit=10): ten threads fully synced in DB (updated_at matches).
    const syncedThreads = Array.from({ length: 10 }, (_, i) => makePost(3000 + i, 18));
    await seedPosts(db, syncedThreads);

    // Page 1: one drifted thread (never stored) sitting beyond the early-stop horizon.
    const driftedThread = makePost(3010, 18);
    const indexThreads = [...syncedThreads, driftedThread];
    const handlers = { onBoards: async () => undefined, onFullThread: async () => undefined };

    // Normal mode: the early-stop at the fully-synced page 0 never sees thread 3010.
    const normal = makeStubSource({
      boards: [board],
      threadsByTag: { "deep-tech": indexThreads },
      fullThreads: new Map([[3010, driftedThread]]),
    });
    await getFullThreadsV2(normal.source, handlers, db);
    assert.equal(normal.calls.threadsList.length, 1, "normal mode must early-stop after the first fully-synced page");
    assert.deepEqual(normal.calls.threadPosts, [], "normal mode must skip the drifted thread beyond the early-stop");

    // Deep mode: sweeps the whole index and refetches the drifted thread.
    const deep = makeStubSource({
      boards: [board],
      threadsByTag: { "deep-tech": indexThreads },
      fullThreads: new Map([[3010, driftedThread]]),
    });
    await getFullThreadsV2(deep.source, handlers, db, { deep: true });
    assert.equal(deep.calls.threadsList.length, 2, "deep mode must page through the whole index");
    assert.deepEqual(deep.calls.threadPosts, [3010], "deep mode must catch drift beyond the early-stop horizon");
  });
});

describe("sync: createSyncService over stub HTTP API", () => {
  let fastify: FastifyInstance;

  let baseUrl: string;
  let db: TestDb;
  let sync: Awaited<ReturnType<typeof createSyncService>>;
  const dataset = buildDataset(3);
  const counters = { postFetches: 0 };

  before(async () => {
    db = await initTestDb();

    fastify = createFastify();
    fastify.get("/v2/board", async (_request, reply) =>
      reply.send({ payload: { boards: dataset.boards } }),
    );
    fastify.get("/v2/board/:tag", async (request, reply) => {
      const { tag } = request.params as { tag: string };
      const query = request.query as { offset?: string; limit?: string };
      const offset = Number(query.offset ?? 0);
      const limit = Number(query.limit ?? 20);
      const posts = (dataset.threadsByTag[tag] ?? []).slice(offset, offset + limit);
      return reply.send({ payload: { posts } });
    });
    fastify.get("/v2/post/:postId", async (request, reply) => {
      const { postId } = request.params as { postId: string };
      counters.postFetches += 1;
      const thread = dataset.fullThreads.get(Number(postId));
      if (!thread) {
        return reply.code(404).send({ error: "not found" });
      }
      return reply.send({ payload: { thread_data: thread } });
    });

    await fastify.listen({ port: 0, host: "127.0.0.1" });
    const address = fastify.server.address();
    if (!address || typeof address === "string") {
      throw new Error("failed to bind stub api");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
    sync = await createSyncService(baseUrl);
  });

  after(async () => {
    await fastify.close();
  });

  it("initial updateAll syncs boards, threads and replies", async () => {
    await sync.updateAll();

    assert.equal(await db.boards.findByTag("tech") !== null, true);
    assert.equal(await db.posts.existsById(1000), true);
    assert.equal(await db.posts.existsById(1001), true);
    assert.equal(counters.postFetches, 4);
  });

  it("periodic updateAll skips unchanged threads", async () => {
    const fetchesBefore = counters.postFetches;
    await sync.updateAll();
    assert.equal(counters.postFetches, fetchesBefore, "no full thread refetch for unchanged data");
  });

  it("updatePartial refetches a single thread and updates db", async () => {
    dataset.fullThreads.set(
      1000,
      makePost(1000, 1, {
        message: "changed message",
        truncated_message: "changed",
        updated_at: 1700000999000,
        replies: [makePost(1001, 1, { parent_id: 1000 })],
      }),
    );

    const fetchesBefore = counters.postFetches;
    await sync.updatePartial(1000);
    assert.equal(counters.postFetches, fetchesBefore + 1);

    const updated = await db.apis.posts.getById(false, 1000);
    assert.ok(updated);
    assert.equal(updated.message, "changed message");
  });

  it("updatePartial validates threadId", async () => {
    await assert.rejects(() => sync.updatePartial(0));
    await assert.rejects(() => sync.updatePartial(Number.NaN));
    await assert.rejects(() => sync.updatePartial(-1));
  });
});

describe("sync: processPosts media handling", () => {
  it("stores media rows without downloading null links", async () => {
    const db = await initTestDb();
    await seedBoards(db, [makeBoard(60, "media-board", "Media")]);

    const thread = makePost(6000, 60, {
      media: {
        images: [{ link: null as unknown as string, preview: null as unknown as string }],
        youtubes: [{ link: "https://youtube.com/watch?v=x", preview: null as unknown as string }],
      },
      replies: [
        makePost(6001, 60, {
          parent_id: 6000,
          media: { images: [{ link: null as unknown as string, preview: null as unknown as string }] },
        }),
      ],
    });

    await processPosts([thread], db);

    const opMedia = await db.media.getByPostId(6000);
    assert.equal(opMedia.length, 2);
    assert.ok(opMedia.every((item) => item.localPath === null));

    const replyMedia = await db.media.getByPostId(6001);
    assert.equal(replyMedia.length, 1);

    // idempotent: second run keeps the same row count
    await processPosts([thread], db);
    assert.equal((await db.media.getByPostId(6000)).length, 2);
    assert.equal((await db.media.getByPostId(6001)).length, 1);
  });

  it("skips media download on private boards", async () => {
    const db = await initTestDb();
    await seedBoards(db, [makeBoard(61, "private-board", "Private", false)]);

    const thread = makePost(6100, 61, {
      media: { images: [{ link: "https://example.com/private.png", preview: null as unknown as string }] },
    });

    await processPosts([thread], db);

    const media = await db.media.getByPostId(6100);
    assert.equal(media.length, 1);
    assert.equal(media[0].localPath, null, "private board media must not be downloaded");
  });
});

describe("sync: processBoards privacy transition", () => {
  it("strips local files when a board becomes private", async () => {
    const db = await initTestDb();
    await seedBoards(db, [makeBoard(70, "strip-board", "Strip")]);
    await seedPosts(db, [makePost(7000, 70)]);

    const dir = await ensureThreadDir(7000);
    const filePath = path.join(dir, "f.png");
    fs.writeFileSync(filePath, "DATA");

    await db.media.replaceForPosts(
      [
        {
          postId: 7000,
          mediaType: MediaType.Image,
          link: null,
          preview: null,
          localPath: "media-data/7000/f.png",
          localPreviewPath: null,
        },
      ],
      [7000],
    );

    await processBoards([makeBoard(70, "strip-board", "Strip", false)], db);

    const board = await db.boards.findById(70);
    assert.ok(board);
    assert.equal(board.isPublic, false);

    const media = await db.media.getByPostId(7000);
    assert.equal(media.length, 1);
    assert.equal(media[0].localPath, null);
    assert.equal(fs.existsSync(filePath), false, "local file must be deleted");
  });
});
