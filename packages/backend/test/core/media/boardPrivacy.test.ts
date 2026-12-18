import "@test/support/env";
import { initTestDb, makeBoard, type TestDb } from "@test/support/db";
import { getPrivateBoardIds } from "@/core/media/boardPrivacy";
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("media/boardPrivacy", () => {
  let db: TestDb;

  before(async () => {
    db = await initTestDb();
    // Ids 20000..20599 stay clear of fixtures used by other suites.
    // i % 3 === 0 → private board.
    for (let i = 0; i < 600; i++) {
      await db.boards.insert(makeBoard(20000 + i, `bp-${i}`, `BP ${i}`, i % 3 !== 0));
    }
  });

  it("returns an empty set for empty input", async () => {
    assert.deepEqual(await getPrivateBoardIds(db.dataSource, []), new Set());
  });

  it("returns only private board ids", async () => {
    const result = await getPrivateBoardIds(db.dataSource, [20000, 20001, 20003]);
    // 20000 (i=0) and 20003 (i=3) are private; 20001 (i=1) is public.
    assert.deepEqual([...result].sort((a, b) => a - b), [20000, 20003]);
  });

  it("dedupes and ignores non-finite ids", async () => {
    const result = await getPrivateBoardIds(db.dataSource, [20000, 20000, NaN, 20003]);
    assert.deepEqual([...result].sort((a, b) => a - b), [20000, 20003]);
  });

  it("ignores unknown board ids", async () => {
    const result = await getPrivateBoardIds(db.dataSource, [999999]);
    assert.equal(result.size, 0);
  });

  it("chunks queries larger than SQL_IN_CHUNK_SIZE (500)", async () => {
    const ids = Array.from({ length: 600 }, (_, i) => 20000 + i);
    const result = await getPrivateBoardIds(db.dataSource, ids);
    // Private boards are i % 3 === 0 for i in 0..599 → 200 of them.
    assert.equal(result.size, 200);
    assert.ok(result.has(20000));
    assert.ok(result.has(20597));
  });
});
