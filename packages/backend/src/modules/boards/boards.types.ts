import type { FastifyRequest } from "fastify";
import type { DbConnection } from "../../core/db/db.types";

/** Repository slices used by the boards module (defined once, shared). */
export type ApiQueries = DbConnection["apis"];
export type ChatRepository = DbConnection["chat"];

/** Service query shapes (domain level, no HTTP concerns). */
export type BoardsListQuery = { unmod: boolean; profileToken: string };
export type BoardQuery = { unmod: boolean; boardTag: string };
export type BoardThreadsQuery = BoardQuery & {
  offset?: number;
  limit?: number;
  threadSize?: number;
};
export type PostByIdQuery = { unmod: boolean; postId: number };
export type FeedQuery = {
  unmod: boolean;
  offset?: number;
  limit?: number;
  threadSize?: number;
};

/**
 * HTTP request shapes for the boards routes. Routes import these; they
 * never declare request types inline (enforced by check-boundaries).
 */
export type ReqBoardsList = FastifyRequest<{ Querystring: { unmod?: string; profileToken?: string } }>;
export type ReqBoard = FastifyRequest<{ Querystring: { unmod?: string }, Params: { boardTag: string } }>;
export type ReqBoardThreads = FastifyRequest<{ Querystring: { unmod?: string, offset?: string, limit?: string, thread_size?: string }, Params: { boardTag: string } }>;
export type ReqThread = FastifyRequest<{ Querystring: { unmod?: string }, Params: { postId: string } }>;
export type ReqPostById = FastifyRequest<{ Querystring: { unmod?: string }, Params: { postId: string } }>;
export type ReqFeed = FastifyRequest<{ Querystring: { unmod?: string, offset?: string, limit?: string, thread_size?: string } }>;