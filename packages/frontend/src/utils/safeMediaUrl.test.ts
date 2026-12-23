import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveMediaUrl, safeMediaUrl } from "./safeMediaUrl.ts";

describe("safeMediaUrl", () => {
  it("allows http(s) and relative paths", () => {
    assert.equal(safeMediaUrl("https://epds.example/api/v2/media/1/a.png"), "https://epds.example/api/v2/media/1/a.png");
    assert.equal(safeMediaUrl("http://localhost:3000/api/v2/media/1/a.png"), "http://localhost:3000/api/v2/media/1/a.png");
    assert.equal(safeMediaUrl("/api/v2/media/1/a.png"), "/api/v2/media/1/a.png");
  });

  it("rejects unexpected schemes", () => {
    assert.equal(safeMediaUrl("javascript:alert(1)"), null);
    assert.equal(safeMediaUrl("data:image/png;base64,aaaa"), null);
    assert.equal(safeMediaUrl("//evil.example/x"), null);
  });
});

describe("resolveMediaUrl", () => {
  it("appends unmod to API media URLs", () => {
    assert.equal(
      resolveMediaUrl("https://epds.example/api/v2/media/1/a.png", true),
      "https://epds.example/api/v2/media/1/a.png?unmod=true",
    );
  });
});
