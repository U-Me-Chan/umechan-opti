import { initTestDb } from "@test/support/db";
import { ApiAppModule } from "@/app/api.app.module";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("chat production salt", () => {
  const originalSalt = process.env.CHAT_PASSPHRASE_SALT;
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (originalSalt === undefined) {
      delete process.env.CHAT_PASSPHRASE_SALT;
    } else {
      process.env.CHAT_PASSPHRASE_SALT = originalSalt;
    }
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it("refuses to start the API in production without CHAT_PASSPHRASE_SALT", async () => {
    await initTestDb();
    delete process.env.CHAT_PASSPHRASE_SALT;
    process.env.NODE_ENV = "production";

    const app = new ApiAppModule({ listenPort: 0, listenHost: "127.0.0.1" });
    await assert.rejects(
      () => app.start(),
      /CHAT_PASSPHRASE_SALT must be set when NODE_ENV=production/,
    );
  });

  it("identifies in production when CHAT_PASSPHRASE_SALT is set", async () => {
    const db = await initTestDb();
    process.env.CHAT_PASSPHRASE_SALT = "prod-test-salt";
    process.env.NODE_ENV = "production";

    const profile = await db.chat.identify("salted-pass");
    assert.ok(profile.token.length > 0);

    const app = new ApiAppModule({ listenPort: 0, listenHost: "127.0.0.1" });
    await app.start();
    try {
      const res = await app.fastify.inject({
        method: "POST",
        url: "/api/v2/chat/identify",
        payload: { passphrase: "salted-pass" },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json<{ ok: boolean }>().ok, true);
    } finally {
      await app.shutdown();
    }
  });
});
