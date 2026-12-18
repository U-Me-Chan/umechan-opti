import type { FastifyRequest } from "fastify";
import type { DbConnection } from "../../core/db/db.types";

/** Repository slices used by the chat module (defined once, shared). */
export type ChatRepository = DbConnection["chat"];
export type BoardsRepository = DbConnection["boards"];

/**
 * Result of a chat operation. Failures carry the exact HTTP status and
 * message so routes can reproduce the pre-refactor response bodies
 * ({ error: string }) byte-for-byte.
 */
export type ChatResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400 | 401 | 404 | 429; error: string };

/** Failure half of ChatResult, widened for the shared sendFailure helper. */
export type ChatFailure = { status: number; error: string };

export type ChatBoardThreadsPayload = {
  items: unknown[];
  hiddenItems: unknown[];
  count: number;
  folders: Array<{ id: number; name: string; boardId: number }>;
};

/**
 * HTTP request shapes for the chat routes. Routes import these; they
 * never declare request types inline (enforced by check-boundaries).
 */
export type ReqChatIdentify = FastifyRequest<{ Body: { passphrase?: string } }>;
export type ReqChatBoardThreads = FastifyRequest<{ Querystring: { profileToken?: string, offset?: string, limit?: string }, Params: { boardTag: string } }>;
export type ReqChatThread = FastifyRequest<{ Querystring: { profileToken?: string }, Params: { postId: string } }>;
export type ReqChatMarkRead = FastifyRequest<{ Body: { profileToken?: string }, Params: { postId: string } }>;
export type ReqChatMarkAllRead = FastifyRequest<{ Body: { profileToken?: string }, Params: { boardTag: string } }>;
export type ReqChatSetHidden = FastifyRequest<{ Body: { profileToken?: string, hidden?: boolean }, Params: { postId: string } }>;
export type ReqChatSetAlias = FastifyRequest<{ Body: { profileToken?: string, alias?: string | null }, Params: { postId: string } }>;
export type ReqChatFolders = FastifyRequest<{ Querystring: { profileToken?: string }, Params: { boardTag: string } }>;
export type ReqChatCreateFolder = FastifyRequest<{ Body: { profileToken?: string, name?: string }, Params: { boardTag: string } }>;
export type ReqChatRenameFolder = FastifyRequest<{ Body: { profileToken?: string, name?: string }, Params: { folderId: string } }>;
export type ReqChatDeleteFolder = FastifyRequest<{ Body: { profileToken?: string }, Params: { folderId: string } }>;
export type ReqChatAssignFolder = FastifyRequest<{ Body: { profileToken?: string, folderId?: number | null }, Params: { postId: string } }>;
export type ReqChatOwnPost = FastifyRequest<{ Body: { profileToken?: string, threadId?: number, postId?: number } }>;