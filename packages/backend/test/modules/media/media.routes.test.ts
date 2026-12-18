import { testTmpDir } from "@test/support/env";
import createFastify from "fastify";
import fs from "node:fs";
import path from "node:path";
import { bindMediaRoutes } from "@/modules/media/media.routes";
import { MediaService } from "@/modules/media/media.service";
import { ensureThreadDir } from "@/core/media/storage";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("media routes", () => {
  let fastify: ReturnType<typeof createFastify>;
  const fileContent = "PNG-DATA-FOR-TEST";

  before(async () => {
    const dir = await ensureThreadDir(123);
    fs.writeFileSync(path.join(dir, "pic.png"), fileContent);

    fastify = createFastify();
    bindMediaRoutes(fastify, new MediaService());
    await fastify.ready();
  });

  after(async () => {
    await fastify.close();
    fs.rmSync(testTmpDir, { recursive: true, force: true });
  });

  it("serves an existing file with proper content type", async () => {
    const res = await fastify.inject({ method: "GET", url: "/api/v2/media/123/pic.png" });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["content-type"], "image/png");
    assert.equal(res.body, fileContent);
    assert.match(String(res.headers["cache-control"]), /immutable/);
  });

  it("returns 404 for missing files", async () => {
    const res = await fastify.inject({ method: "GET", url: "/api/v2/media/123/missing.png" });
    assert.equal(res.statusCode, 404);
  });

  it("returns 400 for invalid thread ids", async () => {
    const res = await fastify.inject({ method: "GET", url: "/api/v2/media/abc/pic.png" });
    assert.equal(res.statusCode, 400);

    const negative = await fastify.inject({ method: "GET", url: "/api/v2/media/-5/pic.png" });
    assert.equal(negative.statusCode, 400);
  });

  it("returns 400 for unsafe filenames", async () => {
    const res = await fastify.inject({ method: "GET", url: "/api/v2/media/123/bad%20name.png" });
    assert.equal(res.statusCode, 400);

    const traversal = await fastify.inject({ method: "GET", url: "/api/v2/media/123/..%2Fsecret.txt" });
    assert.equal(traversal.statusCode, 400);
  });

  it("maps known extensions to mime types", async () => {
    const dir = await ensureThreadDir(124);
    fs.writeFileSync(path.join(dir, "clip.mp4"), "VIDEO");
    fs.writeFileSync(path.join(dir, "anim.gif"), "GIF");

    const mp4 = await fastify.inject({ method: "GET", url: "/api/v2/media/124/clip.mp4" });
    assert.equal(mp4.headers["content-type"], "video/mp4");

    const gif = await fastify.inject({ method: "GET", url: "/api/v2/media/124/anim.gif" });
    assert.equal(gif.headers["content-type"], "image/gif");

    const unknown = await fastify.inject({ method: "GET", url: "/api/v2/media/123/pic.png" });
    assert.equal(unknown.headers["content-type"], "image/png");
  });
});
