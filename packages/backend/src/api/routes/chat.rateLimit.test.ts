import { initTestDb, type TestDb } from "../../test-support/db";
import { createApiServer } from "../server";
import type { FastifyInstance } from "fastify";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("chat identify rate limit", () => {
  let db: TestDb;
  let fastify: FastifyInstance;

  before(async () => {
    db = await initTestDb();
    const server = await createApiServer(0, "127.0.0.1", {});
    fastify = server.fastify;
    await fastify.ready();
  });

  after(async () => {
    await fastify.close();
  });

  it("allows up to 10 attempts per minute then returns 429", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/chat/identify",
        payload: { passphrase: "rate-limit-pass" },
      });
      assert.equal(res.statusCode, 200, `attempt ${i + 1} should succeed`);
    }

    const blocked = await fastify.inject({
      method: "POST",
      url: "/api/v2/chat/identify",
      payload: { passphrase: "rate-limit-pass" },
    });
    assert.equal(blocked.statusCode, 429);
  });
});