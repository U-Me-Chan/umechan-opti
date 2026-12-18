import "@test/support/env";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hashLocalFile } from "@/core/media/hash";
import { resolveAbsolutePath } from "@/core/media/storage";

describe("media/hash", () => {
  it("returns null for a null path", async () => {
    assert.equal(await hashLocalFile(null), null);
  });

  it("returns null for a missing file", async () => {
    assert.equal(await hashLocalFile("definitely/not/here.png"), null);
  });

  it("hashes file contents with sha256", async () => {
    // resolveAbsolutePath only accepts paths under the media-data prefix.
    const rel = "media-data/hash-test/blob.bin";
    const abs = resolveAbsolutePath(rel);
    assert.ok(abs, "resolveAbsolutePath should resolve inside the media data dir");
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    const content = Buffer.from("umechan-hash-test");
    fs.writeFileSync(abs, content);

    const expected = createHash("sha256").update(content).digest("hex");
    assert.equal(await hashLocalFile(rel), expected);

    fs.rmSync(path.dirname(abs), { recursive: true, force: true });
  });
});
