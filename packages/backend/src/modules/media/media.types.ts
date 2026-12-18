import type { FastifyRequest } from "fastify";

export type MediaResolveResult =
  | { ok: true; absolutePath: string }
  | { ok: false; status: 400 | 404; error: string };

/** HTTP request shape for the media routes. */
export type ReqMedia = FastifyRequest<{ Params: { threadId: string; filename: string } }>;
