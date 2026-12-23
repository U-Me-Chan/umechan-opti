import type { FastifyRequest } from "fastify";

export type MediaResolveResult =
  | { ok: true; absolutePath: string }
  | { ok: false; status: 400 | 404; error: string };

/** Whether a thread's board may be served to this request. */
export type ThreadAccessCheck = (threadId: number, unmod: boolean) => Promise<boolean>;

/** HTTP request shape for the media routes. */
export type ReqMedia = FastifyRequest<{
  Params: { threadId: string; filename: string };
  Querystring: { unmod?: string };
}>;
