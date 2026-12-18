import { MAX_PAGE_LIMIT, boundedIntString, nonNegativeIntString } from "@/core/validation";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

/** Compile the schema pattern once per max value. */
const matcher = (max: number) => new RegExp(boundedIntString(max).pattern);

describe("boundedIntString", () => {
  it("accepts every integer in [0, max] for max=500", () => {
    const re = matcher(500);
    for (const value of ["0", "1", "7", "42", "99", "100", "123", "499", "500"]) {
      assert.ok(re.test(value), `expected "${value}" to be accepted`);
    }
  });

  it("rejects values above max", () => {
    const re = matcher(500);
    for (const value of ["501", "510", "999", "1000", "999999999"]) {
      assert.ok(!re.test(value), `expected "${value}" to be rejected`);
    }
  });

  it("rejects leading zeros (unlike nonNegativeIntString)", () => {
    const re = matcher(500);
    assert.ok(!re.test("050"));
    assert.ok(!re.test("007"));
    assert.ok(re.test("0")); // bare zero is fine
    // The unbounded primitive does accept leading zeros (documented legacy).
    assert.ok(new RegExp(nonNegativeIntString.pattern).test("050"));
  });

  it("handles small and boundary max values", () => {
    assert.ok(matcher(0).test("0") && !matcher(0).test("1"));
    assert.ok(matcher(1).test("1") && !matcher(1).test("2"));
    assert.ok(matcher(9).test("9") && !matcher(9).test("10"));
    assert.ok(matcher(10).test("10") && !matcher(10).test("11"));
    assert.ok(matcher(100).test("100") && !matcher(100).test("101"));
    assert.ok(matcher(99).test("99") && !matcher(99).test("100"));
  });

  it("matches the shared MAX_PAGE_LIMIT constant", () => {
    const re = matcher(MAX_PAGE_LIMIT);
    assert.ok(re.test(String(MAX_PAGE_LIMIT)));
    assert.ok(!re.test(String(MAX_PAGE_LIMIT + 1)));
  });

  it("throws on invalid max", () => {
    assert.throws(() => boundedIntString(-1));
    assert.throws(() => boundedIntString(1.5));
    assert.throws(() => boundedIntString(Number.NaN));
  });
});
