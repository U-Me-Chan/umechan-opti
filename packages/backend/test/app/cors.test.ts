import { initTestDb } from "@test/support/db";
import { ApiAppModule } from "@/app/api.app.module";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("CORS allowlist", () => {
  let app: ApiAppModule;

  before(async () => {
    await initTestDb();
    app = new ApiAppModule({ listenPort: 0, listenHost: "127.0.0.1" });
    await app.start();
    await app.fastify.ready();
  });

  after(async () => {
    await app.shutdown();
  });

  it("reflects an allowlisted browser origin", async () => {
    const res = await app.fastify.inject({
      method: "GET",
      url: "/api/v2/health",
      headers: { origin: "http://localhost:3040" },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["access-control-allow-origin"], "http://localhost:3040");
    assert.equal(res.headers["access-control-allow-credentials"], "true");
  });

  it("does not reflect an unknown browser origin", async () => {
    const res = await app.fastify.inject({
      method: "GET",
      url: "/api/v2/health",
      headers: { origin: "https://evil.example" },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["access-control-allow-origin"], undefined);
  });
});
