import "@test/support/env";
import { initTestDb } from "@test/support/db";
import { ApiAppModule } from "@/app/api.app.module";
import type { FastifyInstance } from "fastify";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("health routes", () => {
  let fastify: FastifyInstance;
  let app: ApiAppModule;

  before(async () => {
    await initTestDb();
    app = new ApiAppModule({ listenPort: 0, listenHost: "127.0.0.1" });
    await app.start();
    fastify = app.fastify;
    await fastify.ready();
  });

  after(async () => {
    await app.shutdown();
  });

  it("GET /api/v2/health reports ok with database up", async () => {
    const res = await fastify.inject({ method: "GET", url: "/api/v2/health" });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { ok: true, db: "up" });
  });

  it("GET /api/v2/health requires no auth", async () => {
    const res = await fastify.inject({
      method: "GET",
      url: "/api/v2/health",
      headers: { authorization: "" },
    });
    assert.equal(res.statusCode, 200);
  });
});
