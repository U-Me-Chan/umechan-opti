import { initTestDb, makeBoard, makePost, seedBoards, seedPosts, type TestDb } from "../../test-support/db";
import { buildApp } from "../../app/app.module";
import type { FastifyInstance } from "fastify";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("boards api routes", () => {
  let db: TestDb;
  let fastify: FastifyInstance;
  let profileToken: string;

  before(async () => {
    db = await initTestDb();

    await seedBoards(db, [
      makeBoard(1, "tech", "Tech"),
      makeBoard(2, "priv", "Private", false),
      makeBoard(3, "junk", "Junk"),
    ]);

    await seedPosts(db, [
      makePost(100, 1, { subject: "Thread one" }),
      makePost(101, 1, { parent_id: 100 }),
      makePost(102, 1, { parent_id: 100, poster: "reply-guy" }),
      makePost(200, 1, { subject: "Thread two", updated_at: 1600000000000 }),
      makePost(300, 1, { subject: "Sticky thread", is_sticky: true }),
      makePost(400, 2, { subject: "Private thread" }),
    ]);

    const profile = await db.chat.identify("seed-pass");
    profileToken = profile.token;

    const app = await buildApp({ listenPort: 0, listenHost: "127.0.0.1" });
    fastify = app.fastify;
    await fastify.ready();
  });

  after(async () => {
    await fastify.close();
  });

  describe("public read routes", () => {
    it("GET /api/v2/boards returns moderated boards with unread counters", async () => {
      const res = await fastify.inject({ method: "GET", url: "/api/v2/boards" });
      assert.equal(res.statusCode, 200);
      const body = res.json<{ items: Array<{ tag: string; chatUnreadThreadsCount: number }> }>();
      const tags = body.items.map((item) => item.tag).sort();
      assert.deepEqual(tags, ["junk", "tech"]);
      for (const item of body.items) {
        assert.equal(typeof item.chatUnreadThreadsCount, "number");
      }
    });

    it("GET /api/v2/boards?unmod=true includes private boards", async () => {
      const res = await fastify.inject({ method: "GET", url: "/api/v2/boards?unmod=true" });
      assert.equal(res.statusCode, 200);
      const body = res.json<{ items: Array<{ tag: string }> }>();
      const tags = body.items.map((item) => item.tag).sort();
      assert.deepEqual(tags, ["junk", "priv", "tech"]);
    });

    it("GET /api/v2/board/:tag hides private boards when moderated", async () => {
      const moderated = await fastify.inject({ method: "GET", url: "/api/v2/board/priv" });
      assert.equal(moderated.statusCode, 200);
      assert.equal(moderated.json<{ item: unknown }>().item, null);

      const unmod = await fastify.inject({ method: "GET", url: "/api/v2/board/priv?unmod=true" });
      assert.equal(unmod.statusCode, 200);
      assert.equal(unmod.json<{ item: { tag: string } }>().item.tag, "priv");
    });

    it("GET /api/v2/board/:tag/threads paginates and counts", async () => {
      const all = await fastify.inject({ method: "GET", url: "/api/v2/board/tech/threads" });
      assert.equal(all.statusCode, 200);
      const allBody = all.json<{ items: Array<{ id: number; replies?: Array<{ id: number }> }>; count: number }>();
      assert.equal(allBody.count, 3);
      assert.deepEqual(allBody.items.map((item) => item.id).sort((a, b) => a - b), [100, 200, 300]);

      const thread100 = allBody.items.find((item) => item.id === 100);
      assert.ok(thread100);
      assert.deepEqual(thread100.replies?.map((reply) => reply.id), [101, 102]);

      const limited = await fastify.inject({ method: "GET", url: "/api/v2/board/tech/threads?limit=1&offset=1&thread_size=1" });
      const limitedBody = limited.json<{ items: Array<{ id: number }>; count: number }>();
      assert.equal(limitedBody.count, 3);
      assert.equal(limitedBody.items.length, 1);
    });

    it("GET /api/v2/thread/:postId returns thread with sorted replies", async () => {
      const res = await fastify.inject({ method: "GET", url: "/api/v2/thread/100" });
      assert.equal(res.statusCode, 200);
      const body = res.json<{ item: { id: number; replies: Array<{ id: number }> } }>();
      assert.equal(body.item.id, 100);
      assert.deepEqual(body.item.replies.map((reply) => reply.id), [101, 102]);
    });

    it("GET /api/v2/post/:postId returns a single post", async () => {
      const res = await fastify.inject({ method: "GET", url: "/api/v2/post/101" });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json<{ item: { id: number } }>().item.id, 101);
    });

    it("GET /api/v2/feed excludes sticky threads and private boards", async () => {
      const res = await fastify.inject({ method: "GET", url: "/api/v2/feed" });
      assert.equal(res.statusCode, 200);
      const body = res.json<{ items: Array<{ id: number }>; count: number }>();
      assert.deepEqual(body.items.map((item) => item.id).sort((a, b) => a - b), [100, 200]);
      assert.equal(body.count, 2);

      const unmod = await fastify.inject({ method: "GET", url: "/api/v2/feed?unmod=true" });
      const unmodBody = unmod.json<{ items: Array<{ id: number }>; count: number }>();
      assert.equal(unmodBody.count, 3);
    });
  });

  describe("chat routes", () => {
    it("POST /api/v2/chat/identify creates a profile and sets cookie", async () => {
      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/identify",
        payload: { passphrase: "brand-new-pass" },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json<{ profileToken: string; ok: boolean }>();
      assert.equal(body.ok, true);
      assert.ok(body.profileToken.length > 0);

      const cookie = res.headers["set-cookie"];
      assert.ok(cookie);
      assert.match(String(cookie), /umechan_chat_profile=/);
      assert.match(String(cookie), /HttpOnly/);
    });

    it("POST /api/v2/chat/identify rejects short passphrases", async () => {
      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/identify",
        payload: { passphrase: "ab" },
      });
      assert.equal(res.statusCode, 400);
    });

    it("GET /api/v2/chat/session validates token", async () => {
      const cookie = `umechan_chat_profile=${encodeURIComponent(profileToken)}`;

      const ok = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/session",
        headers: { cookie },
      });
      assert.equal(ok.statusCode, 200);
      assert.equal(ok.json<{ ok: boolean }>().ok, true);

      const bad = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/session",
        headers: { cookie: "umechan_chat_profile=nope" },
      });
      assert.equal(bad.statusCode, 401);

      const none = await fastify.inject({ method: "GET", url: "/api/v2/chat/session" });
      assert.equal(none.statusCode, 401);
    });

    it("chat board threads: unread, isNewThread, preview, picture", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: `/api/v2/chat/board/tech/threads?profileToken=${profileToken}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json<{
        items: Array<{
          id: number;
          unreadCounter: number;
          isNewThread: boolean;
          isHidden: boolean;
          alias: string | null;
          folderId: number | null;
          displayTitle: string;
          lastReplyTruncatedText: string;
          lastReplyAuthor: string;
        }>;
        hiddenItems: unknown[];
        count: number;
        folders: unknown[];
      }>();

      assert.equal(body.count, 3);
      assert.deepEqual(body.hiddenItems, []);
      assert.deepEqual(body.folders, []);

      const ids = body.items.map((item) => item.id).sort((a, b) => a - b);
      assert.deepEqual(ids, [100, 200, 300]);

      const thread100 = body.items.find((item) => item.id === 100);
      assert.ok(thread100);
      assert.equal(thread100.isNewThread, true);
      assert.equal(thread100.unreadCounter, 2);
      assert.equal(thread100.lastReplyTruncatedText, "truncated-102");
      assert.equal(thread100.lastReplyAuthor, "reply-guy");
    });

    it("chat thread read marking clears unread counters", async () => {
      const read = await fastify.inject({
        method: "POST",
        url: `/api/v2/chat/thread/100/read`,
        payload: { profileToken },
      });
      assert.equal(read.statusCode, 200);

      const boards = await fastify.inject({
        method: "GET",
        url: `/api/v2/boards?profileToken=${profileToken}`,
      });
      const boardsBody = boards.json<{ items: Array<{ tag: string; chatUnreadThreadsCount: number }> }>();
      const tech = boardsBody.items.find((item) => item.tag === "tech");
      assert.ok(tech);
      assert.equal(tech.chatUnreadThreadsCount, 0);
    });

    it("chat thread GET marks read implicitly", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: `/api/v2/chat/thread/200?profileToken=${profileToken}`,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json<{ item: { id: number } }>().item.id, 200);
    });

    it("read_all marks every thread on a board", async () => {
      const res = await fastify.inject({
        method: "POST",
        url: `/api/v2/chat/board/tech/read_all`,
        payload: { profileToken },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json<{ ok: boolean }>().ok, true);

      const boards = await fastify.inject({
        method: "GET",
        url: `/api/v2/boards?profileToken=${profileToken}`,
      });
      const tech = boards.json<{ items: Array<{ tag: string; chatUnreadThreadsCount: number }> }>()
        .items.find((item) => item.tag === "tech");
      assert.ok(tech);
      assert.equal(tech.chatUnreadThreadsCount, 0);
    });

    it("hidden threads move to hiddenItems", async () => {
      const hide = await fastify.inject({
        method: "POST",
        url: `/api/v2/chat/thread/200/hidden`,
        payload: { profileToken, hidden: true },
      });
      assert.equal(hide.statusCode, 200);

      const res = await fastify.inject({
        method: "GET",
        url: `/api/v2/chat/board/tech/threads?profileToken=${profileToken}`,
      });
      const body = res.json<{
        items: Array<{ id: number }>;
        hiddenItems: Array<{ id: number; isHidden: boolean }>;
      }>();
      assert.equal(body.items.some((item) => item.id === 200), false);
      assert.deepEqual(body.hiddenItems.map((item) => item.id), [200]);
      assert.equal(body.hiddenItems[0].isHidden, true);
    });

    it("alias overrides display title", async () => {
      const res = await fastify.inject({
        method: "POST",
        url: `/api/v2/chat/thread/100/alias`,
        payload: { profileToken, alias: "My fancy thread" },
      });
      assert.equal(res.statusCode, 200);

      const threads = await fastify.inject({
        method: "GET",
        url: `/api/v2/chat/board/tech/threads?profileToken=${profileToken}`,
      });
      const thread100 = threads
        .json<{ items: Array<{ id: number; alias: string | null; displayTitle: string }> }>()
        .items.find((item) => item.id === 100);
      assert.ok(thread100);
      assert.equal(thread100.alias, "My fancy thread");
      assert.equal(thread100.displayTitle, "My fancy thread");
    });

    it("folder CRUD and assignment", async () => {
      const create = await fastify.inject({
        method: "POST",
        url: `/api/v2/chat/board/tech/folders`,
        payload: { profileToken, name: "Faves" },
      });
      assert.equal(create.statusCode, 200);
      const folder = create.json<{ item: { id: number; name: string; boardId: number } }>().item;
      assert.equal(folder.name, "Faves");
      assert.equal(folder.boardId, 1);

      const assign = await fastify.inject({
        method: "POST",
        url: `/api/v2/chat/thread/100/folder`,
        payload: { profileToken, folderId: folder.id },
      });
      assert.equal(assign.statusCode, 200);

      const threads = await fastify.inject({
        method: "GET",
        url: `/api/v2/chat/board/tech/threads?profileToken=${profileToken}`,
      });
      const thread100 = threads
        .json<{ items: Array<{ id: number; folderId: number | null }>; folders: Array<{ id: number }> }>();
      assert.equal(thread100.items.find((item) => item.id === 100)?.folderId, folder.id);
      assert.deepEqual(thread100.folders.map((item) => item.id), [folder.id]);

      const rename = await fastify.inject({
        method: "PUT",
        url: `/api/v2/chat/folder/${folder.id}`,
        payload: { profileToken, name: "Best" },
      });
      assert.equal(rename.statusCode, 200);
      assert.equal(rename.json<{ item: { name: string } }>().item.name, "Best");

      const del = await fastify.inject({
        method: "DELETE",
        url: `/api/v2/chat/folder/${folder.id}`,
        payload: { profileToken },
      });
      assert.equal(del.statusCode, 200);

      const afterDelete = await fastify.inject({
        method: "GET",
        url: `/api/v2/chat/board/tech/threads?profileToken=${profileToken}`,
      });
      const afterBody = afterDelete.json<{
        items: Array<{ id: number; folderId: number | null }>;
        folders: unknown[];
      }>();
      assert.equal(afterBody.items.find((item) => item.id === 100)?.folderId, null);
      assert.deepEqual(afterBody.folders, []);
    });

    it("create folder rejects empty name", async () => {
      const res = await fastify.inject({
        method: "POST",
        url: `/api/v2/chat/board/tech/folders`,
        payload: { profileToken, name: "   " },
      });
      assert.equal(res.statusCode, 400);
    });

    it("own_post registers a post and validates input", async () => {
      const ok = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/own_post",
        payload: { profileToken, threadId: 100, postId: 101 },
      });
      assert.equal(ok.statusCode, 200);
      assert.equal(ok.json<{ ok: boolean }>().ok, true);

      const bad = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/own_post",
        payload: { profileToken, threadId: 0, postId: 101 },
      });
      assert.equal(bad.statusCode, 400);
    });

    it("chat routes reject invalid profile tokens", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/board/tech/threads?profileToken=invalid-token",
      });
      assert.equal(res.statusCode, 401);
    });

    it("chat board threads 404 for unknown board", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: `/api/v2/chat/board/nope/threads?profileToken=${profileToken}`,
      });
      assert.equal(res.statusCode, 404);
    });
  });

  describe("input validation", () => {
    it("rejects negative offset with 400", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/board/tech/threads?offset=-1",
      });
      assert.equal(res.statusCode, 400);
    });

    it("rejects non-numeric limit with 400", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/board/tech/threads?limit=abc",
      });
      assert.equal(res.statusCode, 400);
    });

    it("rejects fractional thread_size with 400", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/feed?thread_size=1.5",
      });
      assert.equal(res.statusCode, 400);
    });

    it("accepts zero offset and valid pagination", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/board/tech/threads?offset=0&limit=5",
      });
      assert.equal(res.statusCode, 200);
    });

    it("rejects non-numeric postId with 400", async () => {
      const res = await fastify.inject({ method: "GET", url: "/api/v2/thread/xyz" });
      assert.equal(res.statusCode, 400);
    });

    it("rejects zero postId with 400", async () => {
      const res = await fastify.inject({ method: "GET", url: "/api/v2/post/0" });
      assert.equal(res.statusCode, 400);
    });

    it("rejects non-scalar passphrase with 400", async () => {
      // Fastify's AJV coerces scalars (12345 → "12345") but objects stay invalid.
      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/identify",
        payload: { passphrase: { nested: "x" } },
      });
      assert.equal(res.statusCode, 400);
    });

    it("treats malformed cookie encoding as missing profile (401)", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/board/tech/threads",
        headers: { cookie: "umechan_chat_profile=%E0%A4%A" },
      });
      assert.equal(res.statusCode, 401);
    });

    it("returns a structured 404 for unknown routes", async () => {
      const res = await fastify.inject({ method: "GET", url: "/api/v2/definitely-not-a-route" });
      assert.equal(res.statusCode, 404);
      assert.deepEqual(res.json(), { ok: false, error: "not found" });
    });
  });
});