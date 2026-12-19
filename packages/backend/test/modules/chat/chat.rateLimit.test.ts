import { initTestDb } from "@test/support/db";
import { ApiAppModule } from "@/app/api.app.module";
import type { FastifyInstance } from "fastify";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("chat identify rate limit", () => {
  let fastify: FastifyInstance;
  let app: ApiAppModule;

  before(async () => {
    // Initializes the temp DB (migrations) that identify writes profiles into.
    await initTestDb();
    app = new ApiAppModule({ listenPort: 0, listenHost: "127.0.0.1" });
    await app.start();
    fastify = app.fastify;
    await fastify.ready();
  });

  after(async () => {
    await app.shutdown();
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
