import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { IdentifyRateLimiter } from "@/modules/chat/identifyRateLimiter";

describe("IdentifyRateLimiter", () => {
  it("allows up to 10 attempts per identity within the window", () => {
    const limiter = new IdentifyRateLimiter();
    const now = 1_000_000;
    for (let i = 0; i < 10; i++) {
      assert.equal(limiter.tryConsume("ip-a", now + i), true, `attempt ${i + 1} should pass`);
    }
    assert.equal(limiter.tryConsume("ip-a", now + 10), false);
  });

  it("keeps identities independent", () => {
    const limiter = new IdentifyRateLimiter();
    const now = 1_000_000;
    for (let i = 0; i < 10; i++) {
      limiter.tryConsume("ip-a", now + i);
    }
    assert.equal(limiter.tryConsume("ip-b", now), true);
  });

  it("expires hits older than the window", () => {
    const limiter = new IdentifyRateLimiter();
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) {
      limiter.tryConsume("ip-a", t0 + i);
    }
    // Still blocked 59s later...
    assert.equal(limiter.tryConsume("ip-a", t0 + 59_000), false);
    // ...but the oldest hits have aged out just past 60s.
    assert.equal(limiter.tryConsume("ip-a", t0 + 60_001), true);
  });
});
