import { initTestDb, makeBoard, makePost, type TestDb } from "../../../test-support/db";
import { MediaType } from "@umechan/shared";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("repositories", () => {
  let db: TestDb;

  before(async () => {
    db = await initTestDb();
  });

  after(async () => {
    // DataSource is a per-process singleton; nothing to tear down here.
  });

  describe("boards", () => {
    it("inserts, finds and checks existence", async () => {
      await db.boards.insert(makeBoard(10, "rep-tech", "Tech"));

      const found = await db.boards.findById(10);
      assert.ok(found);
      assert.equal(found.tag, "rep-tech");
      assert.equal(found.name, "Tech");
      assert.equal(found.isPublic, true);

      const byTag = await db.boards.findByTag("rep-tech");
      assert.ok(byTag);
      assert.equal(byTag.id, 10);

      assert.equal(await db.boards.isExist(makeBoard(10, "rep-tech", "Tech")), true);
      assert.equal(await db.boards.isExist(makeBoard(999, "nope", "Nope")), false);
    });

    it("updates board fields", async () => {
      await db.boards.insert(makeBoard(11, "rep-upd", "Old name"));
      await db.boards.update(makeBoard(11, "rep-upd", "New name"));

      const found = await db.boards.findById(11);
      assert.ok(found);
      assert.equal(found.name, "New name");
    });

    it("getPrivateIds marks only non-public boards", async () => {
      await db.boards.insert(makeBoard(12, "rep-pub", "Pub"));
      await db.boards.insert(makeBoard(13, "rep-priv", "Priv", false));

      const privateIds = await db.boards.getPrivateIds([12, 13, 13, 404]);
      assert.deepEqual([...privateIds], [13]);
    });

    it("deleteByTag removes the board", async () => {
      await db.boards.insert(makeBoard(14, "rep-del", "Del"));
      await db.boards.deleteByTag("rep-del");
      assert.equal(await db.boards.findByTag("rep-del"), null);
    });
  });

  describe("posts", () => {
    before(async () => {
      await db.boards.insert(makeBoard(20, "rep-posts", "Posts"));
    });

    it("upsertMany inserts and is idempotent-updating", async () => {
      await db.posts.upsertMany([
        makePost(1000, 20, { subject: "first" }),
        makePost(1001, 20, { parent_id: 1000 }),
      ]);

      assert.equal(await db.posts.existsById(1000), true);
      assert.equal(await db.posts.existsById(1001), true);

      // re-upsert with changed fields -> values updated, no duplicates
      await db.posts.upsertMany([makePost(1000, 20, { subject: "second" })]);
      const existingIds = await db.posts.getExistingIds([1000, 1001, 404]);
      assert.deepEqual([...existingIds].sort((a, b) => a - b), [1000, 1001]);

      const updatedAt = await db.posts.getUpdatedAtByIds([1000, 404]);
      assert.equal(updatedAt.get(1000), 1700000000000 + 1000);
      assert.equal(updatedAt.has(404), false);
    });

    it("getExistingIds handles empty input", async () => {
      const result = await db.posts.getExistingIds([]);
      assert.equal(result.size, 0);
    });

    it("updateBoardId moves a post between boards", async () => {
      await db.boards.insert(makeBoard(21, "rep-posts-2", "Posts 2"));
      await db.posts.updateBoardId(1000, 21);
      const updated = await db.posts.updateBoardId(1000, 21);
      assert.ok(updated);
      assert.equal(Number(updated.boardId), 21);
    });

    it("deleteById removes post and its media rows", async () => {
      await db.media.insert({ link: "https://example.com/a.png", preview: null }, 1000, MediaType.Image);
      assert.equal((await db.media.getByPostId(1000)).length, 1);

      await db.posts.deleteById(1000);
      assert.equal(await db.posts.existsById(1000), false);
      assert.equal((await db.media.getByPostId(1000)).length, 0);
    });
  });

  describe("media", () => {
    before(async () => {
      await db.boards.insert(makeBoard(30, "rep-media", "Media"));
      await db.posts.upsertMany([makePost(2000, 30)]);
    });

    it("insert creates a row with deterministic syncId", async () => {
      const row = await db.media.insert(
        { link: "https://example.com/one.png", preview: "https://example.com/one-thumb.png" },
        2000,
        MediaType.Image,
      );
      assert.ok(row.syncId.length > 0);
      assert.equal(row.mediaType, MediaType.Image);

      const rows = await db.media.getByPostId(2000);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].urlOrigin, "https://example.com/one.png");
    });

    it("replaceForPosts keeps matching natural key and drops stale rows", async () => {
      await db.media.replaceForPosts(
        [
          {
            postId: 2000,
            mediaType: MediaType.Image,
            link: "https://example.com/one.png",
            preview: "https://example.com/one-new-thumb.png",
          },
          {
            postId: 2000,
            mediaType: MediaType.YouTube,
            link: "https://example.com/yt",
            preview: null,
          },
        ],
        [2000],
      );

      const rows = await db.media.getByPostId(2000);
      assert.equal(rows.length, 2);

      const image = rows.find((row) => row.mediaType === MediaType.Image);
      assert.ok(image);
      assert.equal(image.urlPreview, "https://example.com/one-new-thumb.png");

      const youtube = rows.find((row) => row.mediaType === MediaType.YouTube);
      assert.ok(youtube);
    });

    it("getByPostIds batches and handles empty input", async () => {
      assert.deepEqual(await db.media.getByPostIds([]), []);
      const rows = await db.media.getByPostIds([2000, 404]);
      assert.equal(rows.length, 2);
    });

    it("dropByPostId removes all rows for a post", async () => {
      await db.media.dropByPostId(2000);
      assert.equal((await db.media.getByPostId(2000)).length, 0);
    });
  });

  describe("settings", () => {
    it("create/get with type coercion", async () => {
      await db.settings.create("rep-str", "string", "v1");
      await db.settings.create("rep-num", "number", "5");

      assert.equal(await db.settings.get("rep-str"), "v1");
      assert.equal(await db.settings.get("rep-num"), 5);
    });

    it("get throws for missing keys, getOptional returns null", async () => {
      await assert.rejects(() => db.settings.get("rep-missing"));
      assert.equal(await db.settings.getOptional("rep-missing"), null);
    });

    it("upsert updates existing and creates missing", async () => {
      await db.settings.upsert("rep-str", "string", "v2");
      assert.equal(await db.settings.get("rep-str"), "v2");

      await db.settings.upsert("rep-num2", "number", "7");
      assert.equal(await db.settings.get("rep-num2"), 7);
    });

    it("set updates value in place", async () => {
      await db.settings.set("rep-num2", "9");
      assert.equal(await db.settings.get("rep-num2"), 9);
    });
  });

  describe("fk enforcement", () => {
    it("rejects posts whose board does not exist (RESTRICT)", async () => {
      await assert.rejects(
        () => db.posts.upsertMany([makePost(9001, 99999)]),
        /FOREIGN KEY constraint failed/,
      );
    });

    it("nulls reply parent when the thread is deleted (SET NULL)", async () => {
      await db.boards.insert(makeBoard(90, "fk-board", "FK"));
      await db.posts.upsertMany([
        makePost(9100, 90),
        makePost(9101, 90, { parent_id: 9100 }),
      ]);
      await db.dataSource.query("DELETE FROM Post WHERE id = ?", [9100]);
      const rows = await db.dataSource.query("SELECT parentId FROM Post WHERE id = ?", [9101]);
      assert.equal(rows[0].parentId, null);
    });

    it("cascades chat rows when a profile is deleted (CASCADE)", async () => {
      const profile = await db.chat.identify("fk-cascade-pass");
      await db.boards.insert(makeBoard(91, "fk-chat", "FK Chat"));
      await db.posts.upsertMany([makePost(9200, 91)]);
      await db.chat.createFolder(profile.id, 91, "Folder");
      await db.chat.markThreadRead(profile.id, 9200, 9200);
      await db.chat.addOwnPost(profile.id, 9200, 9200);

      await db.dataSource.query("DELETE FROM ChatProfile WHERE id = ?", [profile.id]);

      assert.equal((await db.chat.listFolders(profile.id, 91)).length, 0);
      assert.equal((await db.chat.listStatesByProfileAndThreads(profile.id, [9200])).length, 0);
      const own = await db.dataSource.query(
        "SELECT COUNT(*) AS c FROM ProfileOwnPost WHERE profileId = ?",
        [profile.id],
      );
      assert.equal(Number(own[0].c), 0);
    });
  });
});