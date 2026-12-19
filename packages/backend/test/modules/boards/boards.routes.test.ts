import { initTestDb, makeBoard, makePost, seedBoards, seedPosts, type TestDb } from "@test/support/db";
import { ApiAppModule } from "@/app/api.app.module";
import type { FastifyInstance } from "fastify";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("boards api routes", () => {
  let db: TestDb;
  let fastify: FastifyInstance;
  let app: ApiAppModule;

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

    app = new ApiAppModule({ listenPort: 0, listenHost: "127.0.0.1" });
    await app.start();
    fastify = app.fastify;
    await fastify.ready();
  });

  after(async () => {
    await app.shutdown();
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

    it("rejects limit above the page cap with 400", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/board/tech/threads?limit=501",
      });
      assert.equal(res.statusCode, 400);
    });

    it("accepts limit at the page cap", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/board/tech/threads?limit=500",
      });
      assert.equal(res.statusCode, 200);
    });

    it("rejects thread_size above the page cap with 400", async () => {
      const res = await fastify.inject({
        method: "GET",
        url: "/api/v2/feed?thread_size=501",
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

    it("returns a structured 404 for unknown routes", async () => {
      const res = await fastify.inject({ method: "GET", url: "/api/v2/definitely-not-a-route" });
      assert.equal(res.statusCode, 404);
      assert.deepEqual(res.json(), { ok: false, error: "not found" });
    });
  });
});
