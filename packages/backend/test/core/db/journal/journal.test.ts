import { initTestDb, makeBoard, makePost, type TestDb } from "@test/support/db";
import { processBoards } from "@/modules/sync/processors/processBoards";
import { MediaType } from "@umechan/shared";
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";

type JournalRow = { op: string; changes: string; syncRunId: string };

const queryJournal = async (
  db: TestDb,
  tableName: string,
  recordKey: string,
): Promise<JournalRow[]> =>
  db.dataSource.query(
    "SELECT op, changes, syncRunId FROM SyncChangeJournal WHERE tableName = ? AND recordKey = ? ORDER BY id",
    [tableName, recordKey],
  );

describe("sync: change journal", () => {
  let db: TestDb;

  before(async () => {
    db = await initTestDb();
  });

  it("records a post re-board with old and new boardId", async () => {
    await db.boards.insert(makeBoard(300, "jrn-a", "A"));
    await db.boards.insert(makeBoard(301, "jrn-b", "B"));

    await db.posts.syncPostsAndMedia([makePost(30000, 300)], [], "run-seed");
    await db.posts.syncPostsAndMedia([makePost(30000, 301)], [], "run-reboard");

    const entries = await queryJournal(db, "Post", "30000");
    assert.equal(entries.length, 1, "exactly one journal entry for the re-boarded post");
    assert.equal(entries[0].op, "UPDATE");
    assert.equal(entries[0].syncRunId, "run-reboard");
    const changes = JSON.parse(entries[0].changes);
    assert.deepEqual(changes.boardId, { old: 300, new: 301 });
  });

  it("records a post text edit with old and new message", async () => {
    await db.boards.insert(makeBoard(302, "jrn-c", "C"));

    await db.posts.syncPostsAndMedia(
      [makePost(30001, 302, { message: "first", subject: "old-subj" })],
      [],
      "run-seed",
    );
    await db.posts.syncPostsAndMedia(
      [makePost(30001, 302, { message: "second", subject: "new-subj" })],
      [],
      "run-edit",
    );

    const entries = await queryJournal(db, "Post", "30001");
    assert.equal(entries.length, 1);
    const changes = JSON.parse(entries[0].changes);
    assert.deepEqual(changes.message, { old: "first", new: "second" });
    assert.deepEqual(changes.subject, { old: "old-subj", new: "new-subj" });
  });

  it("writes nothing when an upsert carries identical data", async () => {
    await db.boards.insert(makeBoard(303, "jrn-d", "D"));

    const post = makePost(30002, 303);
    await db.posts.syncPostsAndMedia([post], [], "run-seed");
    await db.posts.syncPostsAndMedia([post], [], "run-same");

    const entries = await queryJournal(db, "Post", "30002");
    assert.equal(entries.length, 0, "no journal entry when nothing changed");
  });

  it("does not journal the initial insert (no previous data)", async () => {
    await db.boards.insert(makeBoard(304, "jrn-e", "E"));

    await db.posts.syncPostsAndMedia([makePost(30003, 304)], [], "run-insert");

    const entries = await queryJournal(db, "Post", "30003");
    assert.equal(entries.length, 0, "a brand-new post has no previous data to record");
  });

  it("records a board field change through processBoards", async () => {
    await db.boards.insert(makeBoard(305, "jrn-f", "Old Name"));

    await processBoards([makeBoard(305, "jrn-f", "New Name")], db, "run-board");

    const entries = await queryJournal(db, "Board", "305");
    assert.equal(entries.length, 1);
    assert.equal(entries[0].op, "UPDATE");
    const changes = JSON.parse(entries[0].changes);
    assert.deepEqual(changes.name, { old: "Old Name", new: "New Name" });
    assert.equal("tag" in changes, false, "unchanged columns are not recorded");
  });

  it("records media removal with the previous values", async () => {
    await db.boards.insert(makeBoard(306, "jrn-g", "G"));

    const post = makePost(30004, 306);
    await db.posts.syncPostsAndMedia(
      [post],
      [
        {
          postId: 30004,
          mediaType: MediaType.Image,
          link: "https://example.com/jrn-a.png",
          preview: "https://example.com/jrn-a-thumb.png",
        },
      ],
      "run-media-seed",
    );
    // re-sync the same post without media -> the row is removed upstream
    await db.posts.syncPostsAndMedia([post], [], "run-media-drop");

    const entries = await db.dataSource.query(
      "SELECT op, changes FROM SyncChangeJournal WHERE tableName = 'Media' AND op = 'DELETE' AND changes LIKE '%jrn-a.png%'",
    );
    assert.equal(entries.length, 1);
    const changes = JSON.parse(entries[0].changes);
    assert.equal(changes.urlOrigin.old, "https://example.com/jrn-a.png");
    assert.equal(changes.urlPreview.old, "https://example.com/jrn-a-thumb.png");
    assert.equal(changes.mediaType.old, MediaType.Image);
    assert.equal(changes.postId.old, 30004);
  });

  it("records a media field change (preview update) as UPDATE", async () => {
    await db.boards.insert(makeBoard(307, "jrn-h", "H"));

    const post = makePost(30005, 307);
    await db.posts.syncPostsAndMedia(
      [post],
      [
        {
          postId: 30005,
          mediaType: MediaType.Image,
          link: "https://example.com/jrn-b.png",
          preview: "https://example.com/jrn-b-thumb-v1.png",
        },
      ],
      "run-m1",
    );

    const [row] = await db.dataSource.query(
      "SELECT id FROM Media WHERE postId = ? AND urlOrigin = ?",
      [30005, "https://example.com/jrn-b.png"],
    );
    assert.ok(row, "media row should exist after the first sync");
    const mediaId = String(Number(row.id));

    // same link (natural key unchanged) but a new preview -> UPDATE, not delete+insert
    await db.posts.syncPostsAndMedia(
      [post],
      [
        {
          postId: 30005,
          mediaType: MediaType.Image,
          link: "https://example.com/jrn-b.png",
          preview: "https://example.com/jrn-b-thumb-v2.png",
        },
      ],
      "run-m2",
    );

    const entries = await queryJournal(db, "Media", mediaId);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].op, "UPDATE");
    const changes = JSON.parse(entries[0].changes);
    assert.deepEqual(changes.urlPreview, {
      old: "https://example.com/jrn-b-thumb-v1.png",
      new: "https://example.com/jrn-b-thumb-v2.png",
    });
  });
});
