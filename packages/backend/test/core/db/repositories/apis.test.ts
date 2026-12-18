import { initTestDb, makeBoard, makePost, seedBoards, seedPosts, type TestDb } from "@test/support/db";
import type { Post } from "@/core/db/entities/Post";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

// Covers core/db/repositories/apis.ts: the read-side query bundles with the
// moderated-board filter (isPublic + BANNED_BOARD_TAGS, set in test env).
//
// Fixture boards: api-pub (public), api-priv (private), banned (public but
// banned via env). Threads: 100 (sticky, 3 replies), 200 (fresh, 2 replies)
// on api-pub; 300 on api-priv; 400 on banned.

describe("apis repository", () => {
  let db: TestDb;

  before(async () => {
    db = await initTestDb();

    await seedBoards(db, [
      makeBoard(1, "api-pub", "Public"),
      makeBoard(2, "api-priv", "Private", false),
      makeBoard(3, "banned", "Banned"),
    ]);

    await seedPosts(db, [
      makePost(100, 1, { subject: "Sticky thread", is_sticky: true }),
      makePost(101, 1, { parent_id: 100 }),
      makePost(102, 1, { parent_id: 100 }),
      makePost(103, 1, { parent_id: 100 }),
      makePost(200, 1, { subject: "Fresh thread" }),
      makePost(201, 1, { parent_id: 200 }),
      makePost(202, 1, { parent_id: 200 }),
      makePost(300, 2, { subject: "Private thread" }),
      makePost(400, 3, { subject: "Banned thread" }),
    ]);
  });

  after(() => {
    // DataSource is a per-process singleton; nothing to tear down here.
  });

  describe("boards", () => {
    it("getAll filters private and banned boards when moderated", async () => {
      const moderated = await db.apis.boards.getAll(true);
      assert.deepEqual(moderated.map((b) => b.tag).sort(), ["api-pub"]);

      const all = await db.apis.boards.getAll(false);
      assert.deepEqual(all.map((b) => b.tag).sort(), ["api-priv", "api-pub", "banned"]);
    });

    it("getByTag hides private boards when moderated", async () => {
      const pub = await db.apis.boards.getByTag(true, "api-pub");
      assert.ok(pub);
      assert.equal(pub.tag, "api-pub");

      const priv = await db.apis.boards.getByTag(true, "api-priv");
      assert.equal(priv, null);

      const privUnmod = await db.apis.boards.getByTag(false, "api-priv");
      assert.ok(privUnmod);
      assert.equal(privUnmod.id, 2);
    });
  });

  describe("threads", () => {
    it("getByBoardTag returns threads sticky-first with replies in ascending order", async () => {
      const threads = await db.apis.threads.getByBoardTag(true, "api-pub");
      assert.equal(threads.length, 2);
      // Sticky thread first, then the fresher non-sticky one.
      assert.equal(threads[0].id, 100);
      assert.equal(threads[1].id, 200);
      // Replies attached, capped by threadSize (default 5), ascending.
      assert.deepEqual(threads[0].replies?.map((r) => r.id), [101, 102, 103]);
    });

    it("getByBoardTag caps replies by threadSize", async () => {
      const threads = await db.apis.threads.getByBoardTag(true, "api-pub", 0, 10, 2);
      const sticky = threads.find((t) => t.id === 100);
      assert.ok(sticky);
      // take(threadSize) DESC then reversed -> LAST N replies, ascending.
      assert.deepEqual(sticky.replies?.map((r) => r.id), [102, 103]);
    });

    it("getByBoardTag paginates with offset and limit", async () => {
      const page = await db.apis.threads.getByBoardTag(true, "api-pub", 1, 1);
      assert.equal(page.length, 1);
      assert.equal(page[0].id, 200);
    });

    it("getByBoardTag returns nothing for private or banned boards", async () => {
      assert.deepEqual(await db.apis.threads.getByBoardTag(true, "api-priv"), []);
      assert.deepEqual(await db.apis.threads.getByBoardTag(true, "banned"), []);
      // Unmoderated still sees the private board's threads.
      const priv = await db.apis.threads.getByBoardTag(false, "api-priv");
      assert.deepEqual(priv.map((t) => t.id), [300]);
    });

    it("getCountByBoardTag counts only threads on allowed boards", async () => {
      assert.equal(await db.apis.threads.getCountByBoardTag(true, "api-pub"), 2);
      assert.equal(await db.apis.threads.getCountByBoardTag(true, "api-priv"), 0);
      assert.equal(await db.apis.threads.getCountByBoardTag(false, "api-priv"), 1);
      assert.equal(await db.apis.threads.getCountByBoardTag(true, "banned"), 0);
    });

    it("getById loads a thread with replies sorted ascending", async () => {
      const thread = await db.apis.threads.getById(true, 100);
      assert.ok(thread);
      assert.equal(thread.id, 100);
      assert.deepEqual(thread.replies?.map((r) => r.id), [101, 102, 103]);
    });

    it("getById hides threads on private boards when moderated", async () => {
      assert.equal(await db.apis.threads.getById(true, 300), null);
      const unmod = await db.apis.threads.getById(false, 300);
      assert.ok(unmod);
      assert.equal(unmod.id, 300);
    });
  });

  describe("feed", () => {
    it("getAll excludes sticky threads and orders by updatedAt desc", async () => {
      const feed = await db.apis.feed.getAll(true);
      // Only the fresh non-sticky thread survives moderation (300 private,
      // 400 banned, 100 sticky).
      assert.deepEqual(feed.map((t) => t.id), [200]);
      assert.deepEqual(feed[0].replies?.map((r) => r.id), [201, 202]);
    });

    it("getCount matches getAll under the same filter", async () => {
      assert.equal(await db.apis.feed.getCount(true), 1);
      // Unmoderated: non-sticky threads on all boards = 200, 300, 400.
      assert.equal(await db.apis.feed.getCount(false), 3);
    });
  });

  describe("posts", () => {
    it("getById loads the post tree with board relation", async () => {
      const post = await db.apis.posts.getById(true, 100);
      assert.ok(post);
      assert.equal(post.id, 100);
      assert.ok(post.board);
      assert.equal(post.board.tag, "api-pub");
      assert.deepEqual(post.replies?.map((r: Post) => r.id), [101, 102, 103]);
    });

    it("getById hides posts on private boards when moderated", async () => {
      assert.equal(await db.apis.posts.getById(true, 300), null);
      assert.ok(await db.apis.posts.getById(false, 300));
    });
  });
});
