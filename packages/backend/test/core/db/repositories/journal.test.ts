import "@test/support/env";
import { initTestDb, type TestDb } from "@test/support/db";
import { SyncChangeJournal } from "@/core/db/entities/SyncChangeJournal";
import { DEFAULT_JOURNAL_PAGE_LIMIT } from "@/core/db/repositories/journal";
import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";

type SeedRow = {
  createdAt: number;
  syncRunId: string;
  tableName: string;
  recordKey: string;
  op: string;
  changes: string;
};

const row = (overrides: Partial<SeedRow> = {}): SeedRow => ({
  createdAt: 1000,
  syncRunId: "run-x",
  tableName: "Post",
  recordKey: "1",
  op: "UPDATE",
  changes: JSON.stringify({ message: { old: "a", new: "b" } }),
  ...overrides,
});

describe("journal repository", () => {
  let db: TestDb;

  before(async () => {
    db = await initTestDb();
  });

  beforeEach(async () => {
    await db.dataSource.getRepository(SyncChangeJournal).clear();
  });

  const insert = async (rows: SeedRow[]): Promise<void> => {
    await db.dataSource.getRepository(SyncChangeJournal).insert(rows);
  };

  it("returns rows newest first and parses the changes JSON", async () => {
    await insert([
      row({ recordKey: "1", changes: JSON.stringify({ message: { old: "a", new: "b" } }) }),
      row({ recordKey: "2", createdAt: 2000, changes: JSON.stringify({ subject: { old: "x" } }) }),
    ]);

    const { items, count } = await db.journal.list();
    assert.equal(count, 2);
    assert.equal(items.length, 2);
    // id DESC: the later-inserted row (recordKey "2") comes first.
    assert.equal(items[0].recordKey, "2");
    assert.equal(items[1].recordKey, "1");
    assert.deepEqual(items[0].changes, { subject: { old: "x" } });
  });

  it("defaults to DEFAULT_JOURNAL_PAGE_LIMIT rows per page", async () => {
    await insert(
      Array.from({ length: 150 }, (_, i) =>
        row({ recordKey: String(i), createdAt: 1000 + i, changes: "{}" }),
      ),
    );

    const { items, count } = await db.journal.list();
    assert.equal(count, 150);
    assert.equal(items.length, DEFAULT_JOURNAL_PAGE_LIMIT);
    assert.equal(DEFAULT_JOURNAL_PAGE_LIMIT, 100);
  });

  it("filters by tableName", async () => {
    await insert([
      row({ tableName: "Post", recordKey: "1" }),
      row({ tableName: "Board", recordKey: "2", createdAt: 2000 }),
    ]);

    const { items, count } = await db.journal.list({ tableName: "Board" });
    assert.equal(count, 1);
    assert.equal(items[0].tableName, "Board");
  });

  it("filters by op", async () => {
    await insert([
      row({ op: "UPDATE", recordKey: "1" }),
      row({ op: "DELETE", recordKey: "2", createdAt: 2000, changes: JSON.stringify({ tag: { old: "t" } }) }),
    ]);

    const { items } = await db.journal.list({ op: "DELETE" });
    assert.equal(items.length, 1);
    assert.equal(items[0].op, "DELETE");
  });

  it("filters by syncRunId and recordKey", async () => {
    await insert([
      row({ syncRunId: "run-a", recordKey: "10" }),
      row({ syncRunId: "run-b", recordKey: "10", createdAt: 2000 }),
    ]);

    const { items } = await db.journal.list({ syncRunId: "run-b", recordKey: "10" });
    assert.equal(items.length, 1);
    assert.equal(items[0].syncRunId, "run-b");
  });

  it("filters by an inclusive createdAt range", async () => {
    await insert([
      row({ recordKey: "1", createdAt: 100 }),
      row({ recordKey: "2", createdAt: 200 }),
      row({ recordKey: "3", createdAt: 300 }),
    ]);

    const { items } = await db.journal.list({ createdFrom: 150, createdTo: 250 });
    assert.equal(items.length, 1);
    assert.equal(items[0].recordKey, "2");
  });

  it("paginates with offset and limit", async () => {
    await insert(
      Array.from({ length: 5 }, (_, i) =>
        row({ recordKey: String(i), createdAt: i, changes: "{}" }),
      ),
    );

    const first = await db.journal.list({ offset: 0, limit: 2 });
    assert.equal(first.count, 5);
    // id DESC: 4,3 then 2,1 then 0.
    assert.deepEqual(first.items.map((i) => i.recordKey), ["4", "3"]);

    const second = await db.journal.list({ offset: 2, limit: 2 });
    assert.deepEqual(second.items.map((i) => i.recordKey), ["2", "1"]);
  });

  it("hides bump-only updatedAt rows by default and strips the field from mixed updates", async () => {
    await insert([
      row({
        recordKey: "bump",
        changes: JSON.stringify({ updatedAt: { old: 1, new: 2 } }),
      }),
      row({
        recordKey: "edit",
        createdAt: 2000,
        changes: JSON.stringify({
          message: { old: "a", new: "b" },
          updatedAt: { old: 1, new: 2 },
        }),
      }),
    ]);

    const hidden = await db.journal.list();
    assert.equal(hidden.count, 1);
    assert.equal(hidden.items[0].recordKey, "edit");
    assert.deepEqual(hidden.items[0].changes, { message: { old: "a", new: "b" } });

    const shown = await db.journal.list({ excludeUpdatedAt: false });
    assert.equal(shown.count, 2);
    assert.equal(shown.items.some((item) => item.recordKey === "bump"), true);
    const edit = shown.items.find((item) => item.recordKey === "edit");
    assert.ok(edit);
    assert.deepEqual(edit.changes.updatedAt, { old: 1, new: 2 });
  });
});
