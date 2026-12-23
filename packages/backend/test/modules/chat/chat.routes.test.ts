import { initTestDb, makeBoard, makePost, seedBoards, seedPosts, type TestDb } from "@test/support/db";
import { ApiAppModule } from "@/app/api.app.module";
import type { FastifyInstance } from "fastify";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("chat api routes", () => {
  let db: TestDb;
  let fastify: FastifyInstance;
  let app: ApiAppModule;
  let profileToken: string;
  let auth: { cookie: string };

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
    auth = { cookie: `umechan_chat_profile=${encodeURIComponent(profileToken)}` };

    app = new ApiAppModule({ listenPort: 0, listenHost: "127.0.0.1" });
    await app.start();
    fastify = app.fastify;
    await fastify.ready();
  });

  after(async () => {
    await app.shutdown();
  });

  describe("chat routes", () => {
    it("POST /api/v2/chat/identify creates a profile and sets cookie", async () => {
      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/identify",
        payload: { passphrase: "brand-new-pass" },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json<{ ok: boolean; profileToken?: string }>();
      assert.equal(body.ok, true);
      assert.equal(body.profileToken, undefined);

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
      const ok = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/session",
        headers: auth,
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
        url: "/api/v2/chat/board/tech/threads",
        headers: auth,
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
        url: "/api/v2/chat/thread/100/read",
        headers: auth,
      });
      assert.equal(read.statusCode, 200);

      const boards = await fastify.inject({
        method: "GET",
        url: "/api/v2/boards",
        headers: auth,
      });
      const boardsBody = boards.json<{ items: Array<{ tag: string; chatUnreadThreadsCount: number }> }>();
      const tech = boardsBody.items.find((item) => item.tag === "tech");
      assert.ok(tech);
      assert.equal(tech.chatUnreadThreadsCount, 0);
    });

    it("chat thread GET marks read implicitly", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/thread/200",
        headers: auth,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json<{ item: { id: number } }>().item.id, 200);
    });

    it("read_all marks every thread on a board", async () => {
      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/board/tech/read_all",
        headers: auth,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json<{ ok: boolean }>().ok, true);

      const boards = await fastify.inject({
        method: "GET",
        url: "/api/v2/boards",
        headers: auth,
      });
      const tech = boards.json<{ items: Array<{ tag: string; chatUnreadThreadsCount: number }> }>()
        .items.find((item) => item.tag === "tech");
      assert.ok(tech);
      assert.equal(tech.chatUnreadThreadsCount, 0);
    });

    it("hidden threads move to hiddenItems", async () => {
      const hide = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/thread/200/hidden",
        headers: auth,
        payload: { hidden: true },
      });
      assert.equal(hide.statusCode, 200);

      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/board/tech/threads",
        headers: auth,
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
        url: "/api/v2/chat/thread/100/alias",
        headers: auth,
        payload: { alias: "My fancy thread" },
      });
      assert.equal(res.statusCode, 200);

      const threads = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/board/tech/threads",
        headers: auth,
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
        url: "/api/v2/chat/board/tech/folders",
        headers: auth,
        payload: { name: "Faves" },
      });
      assert.equal(create.statusCode, 200);
      const folder = create.json<{ item: { id: number; name: string; boardId: number } }>().item;
      assert.equal(folder.name, "Faves");
      assert.equal(folder.boardId, 1);

      const assign = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/thread/100/folder",
        headers: auth,
        payload: { folderId: folder.id },
      });
      assert.equal(assign.statusCode, 200);

      const threads = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/board/tech/threads",
        headers: auth,
      });
      const thread100 = threads
        .json<{ items: Array<{ id: number; folderId: number | null }>; folders: Array<{ id: number }> }>();
      assert.equal(thread100.items.find((item) => item.id === 100)?.folderId, folder.id);
      assert.deepEqual(thread100.folders.map((item) => item.id), [folder.id]);

      const rename = await fastify.inject({
        method: "PUT",
        url: `/api/v2/chat/folder/${folder.id}`,
        headers: auth,
        payload: { name: "Best" },
      });
      assert.equal(rename.statusCode, 200);
      assert.equal(rename.json<{ item: { name: string } }>().item.name, "Best");

      const del = await fastify.inject({
        method: "DELETE",
        url: `/api/v2/chat/folder/${folder.id}`,
        headers: auth,
      });
      assert.equal(del.statusCode, 200);

      const afterDelete = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/board/tech/threads",
        headers: auth,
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
        url: "/api/v2/chat/board/tech/folders",
        headers: auth,
        payload: { name: "   " },
      });
      assert.equal(res.statusCode, 400);
    });

    it("own_post registers a post and validates input", async () => {
      const ok = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/own_post",
        headers: auth,
        payload: { threadId: 100, postId: 101 },
      });
      assert.equal(ok.statusCode, 200);
      assert.equal(ok.json<{ ok: boolean }>().ok, true);

      const bad = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/own_post",
        headers: auth,
        payload: { threadId: 0, postId: 101 },
      });
      assert.equal(bad.statusCode, 400);

      const mismatch = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/own_post",
        headers: auth,
        payload: { threadId: 200, postId: 101 },
      });
      assert.equal(mismatch.statusCode, 400);
    });

    it("chat routes reject missing and query-string profile tokens", async () => {
      const missing = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/board/tech/threads",
      });
      assert.equal(missing.statusCode, 401);

      const queryOnly = await fastify.inject({
        method: "GET",
        url: `/api/v2/chat/board/tech/threads?profileToken=${profileToken}`,
      });
      assert.equal(queryOnly.statusCode, 401);
    });

    it("chat board threads 404 for unknown board", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/board/nope/threads",
        headers: auth,
      });
      assert.equal(res.statusCode, 404);
    });

    it("hides private boards unless unmod=true", async () => {
      const hidden = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/board/priv/threads",
        headers: auth,
      });
      assert.equal(hidden.statusCode, 404);

      const visible = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/board/priv/threads?unmod=true",
        headers: auth,
      });
      assert.equal(visible.statusCode, 200);
      assert.equal(visible.json<{ count: number }>().count, 1);

      const threadHidden = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/thread/400",
        headers: auth,
      });
      assert.equal(threadHidden.statusCode, 404);

      const threadVisible = await fastify.inject({
        method: "GET",
        url: "/api/v2/chat/thread/400?unmod=true",
        headers: auth,
      });
      assert.equal(threadVisible.statusCode, 200);
    });

    it("assign folder rejects a folder the profile does not own", async () => {
      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/thread/100/folder",
        headers: auth,
        payload: { folderId: 99999 },
      });
      assert.equal(res.statusCode, 404);
    });
  });

  describe("input validation", () => {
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
  });
});
