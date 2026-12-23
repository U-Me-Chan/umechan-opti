import { DEFAULT_CHAT_PASSPHRASE_SALT, getChatPassphraseSalt } from "@/core/config";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("getChatPassphraseSalt", () => {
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

  it("returns the configured salt", () => {
    process.env.CHAT_PASSPHRASE_SALT = "  custom-salt  ";
    process.env.NODE_ENV = "production";
    assert.equal(getChatPassphraseSalt(), "custom-salt");
  });

  it("falls back to the historical default outside production", () => {
    delete process.env.CHAT_PASSPHRASE_SALT;
    process.env.NODE_ENV = "development";
    assert.equal(getChatPassphraseSalt(), DEFAULT_CHAT_PASSPHRASE_SALT);
  });

  it("treats a blank salt as missing", () => {
    process.env.CHAT_PASSPHRASE_SALT = "   ";
    process.env.NODE_ENV = "development";
    assert.equal(getChatPassphraseSalt(), DEFAULT_CHAT_PASSPHRASE_SALT);
  });

  it("throws in production when the salt is missing", () => {
    delete process.env.CHAT_PASSPHRASE_SALT;
    process.env.NODE_ENV = "production";
    assert.throws(
      () => getChatPassphraseSalt(),
      /CHAT_PASSPHRASE_SALT must be set when NODE_ENV=production/,
    );
  });
});
