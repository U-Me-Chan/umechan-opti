import "../../test-support/env";
import { initTestDb } from "../../test-support/db";
import { buildApp } from "../../app/app.module";
import type { FastifyInstance } from "fastify";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("health routes", () => {
  let fastify: FastifyInstance;

  before(async () => {
    await initTestDb();
    const app = await buildApp({ listenPort: 0, listenHost: "127.0.0.1" });
    fastify = app.fastify;
    await fastify.ready();
  });

  after(async () => {
    await fastify.close();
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