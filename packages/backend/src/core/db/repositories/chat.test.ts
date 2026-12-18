import { initTestDb, makeBoard, makePost, seedBoards, seedPosts, type TestDb } from "../../../test-support/db";
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("chat repository", () => {
  let db: TestDb;

  before(async () => {
    db = await initTestDb();
    await seedBoards(db, [makeBoard(30, "chat-board", "Chat")]);
    await seedPosts(db, [
      makePost(3100, 30, { subject: "Thread A" }),
      makePost(3101, 30, { parent_id: 3100 }),
      makePost(3102, 30, { parent_id: 3100 }),
      makePost(3200, 30, { subject: "Thread B" }),
    ]);
  });

  describe("identify / session", () => {
    it("returns the same profile for the same trimmed passphrase", async () => {
      const a = await db.chat.identify("  tea-pass  ");
      const b = await db.chat.identify("tea-pass");
      assert.equal(a.id, b.id);
      assert.equal(a.token, b.token);
    });

    it("creates distinct profiles for different passphrases", async () => {
      const a = await db.chat.identify("chat-pass-a");
      const b = await db.chat.identify("chat-pass-b");
      assert.notEqual(a.id, b.id);
    });

    it("profileByToken finds known tokens and returns null for unknown", async () => {
      const p = await db.chat.identify("chat-session-pass");
      const found = await db.chat.profileByToken(p.token);
      assert.ok(found);
      assert.equal(found.id, p.id);
      assert.equal(await db.chat.profileByToken("no-such-token"), null);
    });
  });

  describe("thread listing", () => {
    it("lists only root posts of a board", async () => {
      const threads = await db.chat.listThreadsByBoard("chat-board");
      const ids = threads.map((t) => Number(t.id)).sort((a, b) => a - b);
      assert.deepEqual(ids, [3100, 3200]);
    });

    it("counts root posts per board", async () => {
      assert.equal(await db.chat.countThreadsByBoard("chat-board"), 2);
      assert.equal(await db.chat.countThreadsByBoard("no-such-board"), 0);
    });

    it("threadWithReplies attaches replies sorted by id", async () => {
      const thread = await db.chat.threadWithReplies(3100);
      assert.ok(thread);
      assert.equal(Number(thread.id), 3100);
      assert.equal(thread.replies?.length, 2);
      assert.deepEqual(thread.replies?.map((r) => Number(r.id)), [3101, 3102]);
    });
  });

  describe("thread state", () => {
    it("markThreadRead sets lastSeen and unread excludes own posts", async () => {
      const p = await db.chat.identify("chat-state-pass");
      const state = await db.chat.markThreadRead(p.id, 3100, 3101);
      assert.equal(Number(state.lastSeenPostId), 3101);
      // Reply 3102 is newer than lastSeen 3101 → one unread.
      assert.equal(await db.chat.unreadCountForThread(p.id, 3100, 3101), 1);
      await db.chat.addOwnPost(p.id, 3100, 3102);
      assert.equal(await db.chat.unreadCountForThread(p.id, 3100, 3101), 0);
    });

    it("setHidden and setAlias update state", async () => {
      const p = await db.chat.identify("chat-flags-pass");
      const hidden = await db.chat.setHidden(p.id, 3200, true);
      assert.equal(hidden.hidden, true);
      const aliased = await db.chat.setAlias(p.id, 3200, "  my alias  ");
      assert.equal(aliased.alias, "my alias");
      const cleared = await db.chat.setAlias(p.id, 3200, "   ");
      assert.equal(cleared.alias, null);
    });

    it("markAllReadByBoard marks every thread on the board", async () => {
      const p = await db.chat.identify("chat-markall-pass");
      await db.chat.markAllReadByBoard(p.id, "chat-board");
      const states = await db.chat.listStatesByProfileAndThreads(p.id, [3100, 3200]);
      assert.equal(states.length, 2);
      for (const s of states) {
        assert.ok(Number(s.lastSeenPostId) > 0);
      }
    });
  });

  describe("folders", () => {
    it("create, list, rename, assign and delete", async () => {
      const p = await db.chat.identify("chat-folder-pass");
      const board = await db.boards.findByTag("chat-board");
      assert.ok(board);

      const folder = await db.chat.createFolder(p.id, board.id, "  Favorites  ");
      assert.equal(folder.name, "Favorites");
      assert.equal((await db.chat.listFolders(p.id, board.id)).length, 1);

      const renamed = await db.chat.renameFolder(p.id, folder.id, "Best");
      assert.equal(renamed?.name, "Best");

      await db.chat.markThreadRead(p.id, 3100, 3100);
      const assigned = await db.chat.assignThreadFolder(p.id, 3100, folder.id);
      assert.equal(Number(assigned.folderId), folder.id);

      const deleted = await db.chat.deleteFolder(p.id, folder.id);
      assert.equal(deleted, true);
      assert.equal((await db.chat.listFolders(p.id, board.id)).length, 0);

      const states = await db.chat.listStatesByProfileAndThreads(p.id, [3100]);
      assert.equal(states[0]?.folderId, null);
    });

    it("rename/delete return null/false for unknown folder", async () => {
      const p = await db.chat.identify("chat-folder-missing-pass");
      assert.equal(await db.chat.renameFolder(p.id, 999999, "X"), null);
      assert.equal(await db.chat.deleteFolder(p.id, 999999), false);
    });
  });
});