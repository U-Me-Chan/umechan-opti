import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveEpdsBaseUrl } from "./epdsBaseUrl.ts";

const PUBLIC_URL = "https://epds.kugi.club/api";
const INTERNAL_URL = "http://backend:3000/api";

test("browser context always uses the public URL, even when an internal URL is set", () => {
  assert.equal(
    resolveEpdsBaseUrl({ isServer: false, internalUrl: INTERNAL_URL, publicUrl: PUBLIC_URL }),
    PUBLIC_URL,
  );
});

test("server context prefers the internal URL over the public one", () => {
  assert.equal(
    resolveEpdsBaseUrl({ isServer: true, internalUrl: INTERNAL_URL, publicUrl: PUBLIC_URL }),
    INTERNAL_URL,
  );
});

test("server context falls back to the public URL when no internal URL is set", () => {
  assert.equal(
    resolveEpdsBaseUrl({ isServer: true, internalUrl: undefined, publicUrl: PUBLIC_URL }),
    PUBLIC_URL,
  );
});

test("empty internal URL counts as unset", () => {
  assert.equal(
    resolveEpdsBaseUrl({ isServer: true, internalUrl: "", publicUrl: PUBLIC_URL }),
    PUBLIC_URL,
  );
});

test("no URLs configured at all resolves to undefined", () => {
  assert.equal(resolveEpdsBaseUrl({ isServer: true, internalUrl: undefined, publicUrl: undefined }), undefined);
  assert.equal(resolveEpdsBaseUrl({ isServer: false, internalUrl: INTERNAL_URL, publicUrl: undefined }), undefined);
});