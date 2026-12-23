import fs from "node:fs";
import path from "node:path";
import { FastifyInstance } from "fastify";
import type { MediaService } from "./media.service";
import type { ReqMedia } from "./media.types";

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  mp4: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  mov: "video/quicktime",
};

const contentTypeForFilename = (filename: string): string => {
  const ext = path.extname(filename).slice(1).toLowerCase();
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
};

/** Thin HTTP layer: validation via MediaService, then streaming with cache headers. */
export const bindMediaRoutes = (fastify: FastifyInstance, media: MediaService) => {
  fastify.get("/api/v2/media/:threadId/:filename", async (request: ReqMedia, reply) => {
    const threadId = Number(request.params.threadId);
    const filename = request.params.filename;
    const unmod = request.query?.unmod === "true";

    const resolved = media.resolveFile(threadId, filename);
    if (!resolved.ok) {
      reply.status(resolved.status).send({ error: resolved.error });
      return;
    }

    if (!(await media.isThreadVisible(threadId, unmod))) {
      reply.status(404).send({ error: "not found" });
      return;
    }

    reply
      .header("Content-Type", contentTypeForFilename(filename))
      .header("Cache-Control", unmod ? "private, max-age=31536000, immutable" : "public, max-age=31536000, immutable");

    return reply.send(fs.createReadStream(resolved.absolutePath));
  });
};
