import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRevalidateAuth, extractRevalidateTags } from "./revalidate.core.ts";

test("auth passes when the provided secret matches the expected one", () => {
  assert.equal(checkRevalidateAuth("s3cret-token", "s3cret-token"), true);
});

test("auth fails when the provided secret differs", () => {
  assert.equal(checkRevalidateAuth("wrong-token", "s3cret-token"), false);
});

test("auth fails when the expected secret is unset", () => {
  assert.equal(checkRevalidateAuth("anything", undefined), false);
});

test("auth fails when the provided secret is missing", () => {
  assert.equal(checkRevalidateAuth(undefined, "s3cret-token"), false);
});

test("auth fails on a length mismatch without throwing", () => {
  assert.equal(checkRevalidateAuth("short", "a-much-longer-secret"), false);
});

test("extracts a valid array of tags", () => {
  assert.deepEqual(extractRevalidateTags({ tags: ["board:gdn", "thread:31201"] }), [
    "board:gdn",
    "thread:31201",
  ]);
});

test("accepts an empty tags array", () => {
  assert.deepEqual(extractRevalidateTags({ tags: [] }), []);
});

test("rejects a non-object body", () => {
  assert.equal(extractRevalidateTags(null), null);
  assert.equal(extractRevalidateTags("nope"), null);
  assert.equal(extractRevalidateTags(42), null);
});

test("rejects a missing or non-array tags field", () => {
  assert.equal(extractRevalidateTags({}), null);
  assert.equal(extractRevalidateTags({ tags: "board:gdn" }), null);
});

test("rejects arrays containing non-string or empty tags", () => {
  assert.equal(extractRevalidateTags({ tags: ["ok", 42] }), null);
  assert.equal(extractRevalidateTags({ tags: ["ok", ""] }), null);
});