import "@test/support/env";
import { initTestDb, type TestDb } from "@test/support/db";
import { ApiAppModule } from "@/app/api.app.module";
import { SyncChangeJournal } from "@/core/db/entities/SyncChangeJournal";
import type { FastifyInstance } from "fastify";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";

type JournalBody = {
  items: Array<{
    id: number;
    createdAt: number;
    syncRunId: string;
    tableName: string;
    recordKey: string;
    op: string;
    changes: Record<string, unknown>;
  }>;
  count: number;
};

const journalHeaders = { "x-journal-secret": "test-journal-secret" };

describe("journal route", () => {
  let fastify: FastifyInstance;
  let app: ApiAppModule;
  let db: TestDb;

  before(async () => {
    db = await initTestDb();
    app = new ApiAppModule({ listenPort: 0, listenHost: "127.0.0.1" });
    await app.start();
    fastify = app.fastify;
    await fastify.ready();
  });

  after(async () => {
    await app.shutdown();
  });

  beforeEach(async () => {
    await db.dataSource.getRepository(SyncChangeJournal).clear();
  });

  const insert = async (
    rows: Array<Partial<SyncChangeJournal> & { changes: string }>,
  ): Promise<void> => {
    await db.dataSource.getRepository(SyncChangeJournal).insert(rows);
  };

  it("GET /api/v2/util/journal rejects requests without the shared secret", async () => {
    const res = await fastify.inject({ method: "GET", url: "/api/v2/util/journal" });
    assert.equal(res.statusCode, 401);
  });

  it("GET /api/v2/util/journal returns an empty journal by default", async () => {
    const res = await fastify.inject({ method: "GET", url: "/api/v2/util/journal", headers: journalHeaders });
    assert.equal(res.statusCode, 200);
    const body = res.json<JournalBody>();
    assert.deepEqual(body.items, []);
    assert.equal(body.count, 0);
  });

  it("lists rows newest first with parsed changes", async () => {
    await insert([
      {
        createdAt: 100,
        syncRunId: "run-1",
        tableName: "Post",
        recordKey: "65070",
        op: "UPDATE",
        changes: JSON.stringify({ message: { old: "a", new: "b" } }),
      },
      {
        createdAt: 200,
        syncRunId: "run-1",
        tableName: "Post",
        recordKey: "71794",
        op: "DELETE",
        changes: JSON.stringify({ message: { old: "x" } }),
      },
    ]);

    const res = await fastify.inject({ method: "GET", url: "/api/v2/util/journal", headers: journalHeaders });
    assert.equal(res.statusCode, 200);
    const body = res.json<JournalBody>();
    assert.equal(body.count, 2);
    assert.equal(body.items[0].recordKey, "71794");
    assert.deepEqual(body.items[0].changes, { message: { old: "x" } });
  });

  it("applies table_name and op filters", async () => {
    await insert([
      { createdAt: 1, syncRunId: "r", tableName: "Post", recordKey: "1", op: "UPDATE", changes: "{}" },
      { createdAt: 2, syncRunId: "r", tableName: "Board", recordKey: "2", op: "DELETE", changes: "{}" },
    ]);

    const res = await fastify.inject({
      method: "GET",
      url: "/api/v2/util/journal?table_name=Board&op=DELETE",
      headers: journalHeaders,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json<JournalBody>();
    assert.equal(body.count, 1);
    assert.equal(body.items[0].tableName, "Board");
    assert.equal(body.items[0].op, "DELETE");
  });

  it("rejects an op outside UPDATE/DELETE with 400", async () => {
    const res = await fastify.inject({ method: "GET", url: "/api/v2/util/journal?op=INSERT", headers: journalHeaders });
    assert.equal(res.statusCode, 400);
  });

  it("hides bump-only updatedAt rows unless exclude_updated_at=false", async () => {
    await insert([
      {
        createdAt: 1,
        syncRunId: "r",
        tableName: "Post",
        recordKey: "bump",
        op: "UPDATE",
        changes: JSON.stringify({ updatedAt: { old: 1, new: 2 } }),
      },
      {
        createdAt: 2,
        syncRunId: "r",
        tableName: "Post",
        recordKey: "edit",
        op: "UPDATE",
        changes: JSON.stringify({ message: { old: "a", new: "b" }, updatedAt: { old: 1, new: 2 } }),
      },
    ]);

    const hidden = await fastify.inject({ method: "GET", url: "/api/v2/util/journal", headers: journalHeaders });
    assert.equal(hidden.statusCode, 200);
    const hiddenBody = hidden.json<JournalBody>();
    assert.equal(hiddenBody.count, 1);
    assert.equal(hiddenBody.items[0].recordKey, "edit");
    assert.equal("updatedAt" in hiddenBody.items[0].changes, false);

    const shown = await fastify.inject({
      method: "GET",
      url: "/api/v2/util/journal?exclude_updated_at=false",
      headers: journalHeaders,
    });
    assert.equal(shown.json<JournalBody>().count, 2);
  });

  it("defaults to 100 items per page", async () => {
    await insert(
      Array.from({ length: 120 }, (_, i) => ({
        createdAt: i,
        syncRunId: "r",
        tableName: "Post",
        recordKey: String(i),
        op: "UPDATE",
        changes: "{}",
      })),
    );

    const res = await fastify.inject({ method: "GET", url: "/api/v2/util/journal", headers: journalHeaders });
    assert.equal(res.statusCode, 200);
    const body = res.json<JournalBody>();
    assert.equal(body.count, 120);
    assert.equal(body.items.length, 100);
  });
});
