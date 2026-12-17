import { FastifyInstance, FastifyRequest } from "fastify";
import type { DbConnection } from "../../db/connection";
import { serializeMedia, serializePost, serializePosts } from "../serializers/post";

const CHAT_COOKIE_NAME = "umechan_chat_profile";
const identifyRateLimit = new Map<string, number[]>();

/**
 * Zero-dep input validation schemas (Fastify built-in AJV).
 * Querystring/params arrive as strings, so numeric fields are validated
 * with patterns instead of type coercion: this rejects "abc", "-1", "1.5"
 * with a 400 instead of silently producing NaN / negative SQL offsets.
 */
const nonNegativeIntString = { type: "string", pattern: "^[0-9]+$" };
const positiveIntString = { type: "string", pattern: "^[1-9][0-9]*$" };
const boardTagSchema = { type: "string", minLength: 1, maxLength: 64 };
const jsonSchema = (props: Record<string, unknown>) => ({ type: "object", properties: props });
const threadsQuerySchema = jsonSchema({
  unmod: { type: "string" },
  offset: nonNegativeIntString,
  limit: nonNegativeIntString,
  thread_size: nonNegativeIntString,
});
const chatThreadsQuerySchema = jsonSchema({
  profileToken: { type: "string" },
  offset: nonNegativeIntString,
  limit: nonNegativeIntString,
});

const readCookie = (cookieHeader: string | undefined, cookieName: string): string | null => {
  if (!cookieHeader) return null;
  const chunks = cookieHeader.split(";").map((item) => item.trim());
  for (const chunk of chunks) {
    const [key, ...rest] = chunk.split("=");
    if (key === cookieName) {
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        // Malformed percent-encoding in the cookie header: treat as no profile.
        return null;
      }
    }
  }
  return null;
};

const getProfileToken = (request: FastifyRequest, fallbackToken?: string): string => {
  const fromCookie = readCookie(request.headers.cookie, CHAT_COOKIE_NAME);
  if (fromCookie) return fromCookie;
  return String(fallbackToken ?? "");
};

export const bindBoardsRoutes = (fastify: FastifyInstance, db: DbConnection) => {
  type ReqBoardsList = FastifyRequest<{ Querystring: { unmod?: string; profileToken?: string } }>;
  fastify.get('/api/v2/boards', async (request: ReqBoardsList, reply) => {
    const boards = await db.apis.boards.getAll(request.query.unmod !== 'true');
    const profileToken = getProfileToken(request, request.query.profileToken);
    const profile = await db.chat.profileByToken(profileToken);
    const boardNumericIds = boards.map((b) => Number(b.id));
    let unreadThreadsByBoardId = new Map<number, number>();
    if (profile && boardNumericIds.length > 0) {
      unreadThreadsByBoardId = await db.chat.countThreadsWithUnreadByBoardIds(profile.id, boardNumericIds);
    }
    reply.send({
      items: boards.map((b) => ({
        ...b,
        chatUnreadThreadsCount: unreadThreadsByBoardId.get(Number(b.id)) ?? 0,
      })),
    });
  });

  type ReqBoard = FastifyRequest<{ Querystring: { unmod?: string }, Params: { boardTag: string } }>;
  fastify.get('/api/v2/board/:boardTag', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }) },
  }, async (request: ReqBoard, reply) => {
    const board = await db.apis.boards.getByTag(request.query.unmod !== 'true', request.params.boardTag);
    reply.send({ item: board });
  });

  type ReqBoardThreads = FastifyRequest<{ Querystring: { unmod?: string, offset?: string, limit?: string, thread_size?: string }, Params: { boardTag: string } }>;
  fastify.get('/api/v2/board/:boardTag/threads', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }), querystring: threadsQuerySchema },
  }, async (request: ReqBoardThreads, reply) => {
    const threads = await db.apis.threads.getByBoardTag(
      request.query.unmod !== 'true',
      request.params.boardTag,
      Number(request.query.offset) || undefined,
      Number(request.query.limit) || undefined,
      Number(request.query.thread_size) || undefined,
    );
    const threadsCount = await db.apis.threads.getCountByBoardTag(request.query.unmod !== 'true', request.params.boardTag);

    reply.send({ items: serializePosts(threads), count: threadsCount });
  });

  type ReqThread = FastifyRequest<{ Querystring: { unmod?: string }, Params: { postId: string } }>;
  fastify.get('/api/v2/thread/:postId', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqThread, reply) => {
    const data = await db.apis.threads.getById(
      request.query.unmod !== 'true',
      Number(request.params.postId)
    );
    reply.send({ item: serializePost(data) });
  });

  type ReqPostById = FastifyRequest<{ Querystring: { unmod?: string }, Params: { postId: string } }>;
  fastify.get('/api/v2/post/:postId', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqPostById, reply) => {
    const data = await db.apis.posts.getById(
      request.query.unmod !== 'true',
      Number(request.params.postId)
    );
    reply.send({ item: serializePost(data) });
  });

  type ReqFeed = FastifyRequest<{ Querystring: { unmod?: string, offset?: string, limit?: string, thread_size?: string } }>;
  fastify.get('/api/v2/feed', {
    schema: { querystring: threadsQuerySchema },
  }, async (request: ReqFeed, reply) => {
    const data = await db.apis.feed.getAll(
      request.query.unmod !== 'true',
      Number(request.query.offset) || undefined,
      Number(request.query.limit) || undefined,
      Number(request.query.thread_size) || undefined,
    );
    const threadsCount = await db.apis.feed.getCount(request.query.unmod !== 'true');

    reply.send({ items: serializePosts(data), count: threadsCount });
  });

  type ReqChatIdentify = FastifyRequest<{ Body: { passphrase?: string } }>;
  fastify.post('/api/v2/chat/identify', {
    schema: { body: jsonSchema({ passphrase: { type: "string", maxLength: 1024 } }) },
  }, async (request: ReqChatIdentify, reply) => {
    const identity = request.ip ?? "unknown";
    const now = Date.now();
    const history = (identifyRateLimit.get(identity) ?? []).filter((ts) => now - ts < 60_000);
    if (history.length >= 10) {
      reply.status(429).send({ error: "too many identify attempts" });
      return;
    }
    identifyRateLimit.set(identity, [...history, now]);

    const passphrase = String(request.body?.passphrase ?? "").trim();
    if (passphrase.length < 3) {
      reply.status(400).send({ error: "passphrase is too short" });
      return;
    }
    const profile = await db.chat.identify(passphrase);
    const cookieFlags = ["Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=31536000"];
    if (process.env.COOKIE_SECURE === "1") {
      cookieFlags.push("Secure");
    }
    reply.header("Set-Cookie", `${CHAT_COOKIE_NAME}=${encodeURIComponent(profile.token)}; ${cookieFlags.join("; ")}`);
    reply.send({ profileToken: profile.token, ok: true });
  });

  fastify.get('/api/v2/chat/session', async (request, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request));
    if (!profile) {
      reply.status(401).send({ ok: false });
      return;
    }
    reply.send({ ok: true });
  });

  type ReqChatBoardThreads = FastifyRequest<{ Querystring: { profileToken?: string, offset?: string, limit?: string }, Params: { boardTag: string } }>;
  fastify.get('/api/v2/chat/board/:boardTag/threads', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }), querystring: chatThreadsQuerySchema },
  }, async (request: ReqChatBoardThreads, reply) => {
    const profileToken = getProfileToken(request, request.query.profileToken);
    const profile = await db.chat.profileByToken(profileToken);
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }

    const board = await db.boards.findByTag(request.params.boardTag);
    if (!board) {
      reply.status(404).send({ error: "board not found" });
      return;
    }

    const offset = Number(request.query.offset) || 0;
    const limit = Number(request.query.limit) || undefined;
    const threads = await db.chat.listThreadsByBoard(request.params.boardTag, offset, limit);
    const count = await db.chat.countThreadsByBoard(request.params.boardTag);
    const threadIds = threads.map((item) => Number(item.id));
    const [states, folders, lastReplyPreviewByThread, firstImageMediaByThread] = await Promise.all([
      db.chat.listStatesByProfileAndThreads(profile.id, threadIds),
      db.chat.listFolders(profile.id, board.id),
      db.chat.lastReplyPreviewByThreadIds(threadIds),
      db.chat.firstPissykakaImageMediaByThreadIds(threadIds),
    ]);
    const statesMap = new Map(states.map((item) => [item.threadId, item]));

    const responseItems = await Promise.all(threads.map(async (thread) => {
      const state = statesMap.get(thread.id);
      const lastSeenPostId = Number(state?.lastSeenPostId ?? 0);
      const unreadCounter = await db.chat.unreadCountForThread(profile.id, thread.id, lastSeenPostId);
      const displayTitle = state?.alias?.trim() || thread.subject?.trim() || `Thread #${thread.id}`;
      const thumb = firstImageMediaByThread.get(thread.id);
      const lastPreview = lastReplyPreviewByThread.get(thread.id);
      const serializedThread = serializePost(thread);
      if (!serializedThread) return null;
      return {
        ...serializedThread,
        unreadCounter,
        isNewThread: state?.lastSeenPostId == null,
        isHidden: Boolean(state?.hidden),
        alias: state?.alias ?? null,
        folderId: state?.folderId ?? null,
        displayTitle,
        firstPicture: thumb ? serializeMedia(thumb) : null,
        lastReplyTruncatedText: lastPreview?.truncatedText ?? "",
        lastReplyAuthor: lastPreview?.author ?? "",
      };
    }));

    reply.send({
      items: responseItems.filter((item): item is NonNullable<typeof item> => item != null && !item.isHidden),
      hiddenItems: responseItems.filter((item): item is NonNullable<typeof item> => item != null && item.isHidden),
      count,
      folders: folders.map((item) => ({ id: item.id, name: item.name, boardId: item.boardId })),
    });
  });

  type ReqChatThread = FastifyRequest<{ Querystring: { profileToken?: string }, Params: { postId: string } }>;
  fastify.get('/api/v2/chat/thread/:postId', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqChatThread, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.query.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    const thread = await db.chat.threadWithReplies(Number(request.params.postId));
    if (!thread) {
      reply.status(404).send({ error: "thread not found" });
      return;
    }
    const lastPostId = Number(thread.replies?.length ? thread.replies[thread.replies.length - 1].id : thread.id);
    await db.chat.markThreadRead(profile.id, thread.id, lastPostId);
    reply.send({ item: serializePost(thread) });
  });

  type ReqChatMarkRead = FastifyRequest<{ Body: { profileToken?: string }, Params: { postId: string } }>;
  fastify.post('/api/v2/chat/thread/:postId/read', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqChatMarkRead, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.body?.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    const thread = await db.chat.threadWithReplies(Number(request.params.postId));
    if (!thread) {
      reply.status(404).send({ error: "thread not found" });
      return;
    }
    const lastPostId = Number(thread.replies?.length ? thread.replies[thread.replies.length - 1].id : thread.id);
    await db.chat.markThreadRead(profile.id, thread.id, lastPostId);
    reply.send({ ok: true });
  });

  type ReqChatMarkAllRead = FastifyRequest<{ Body: { profileToken?: string }, Params: { boardTag: string } }>;
  fastify.post('/api/v2/chat/board/:boardTag/read_all', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }) },
  }, async (request: ReqChatMarkAllRead, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.body?.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    await db.chat.markAllReadByBoard(profile.id, request.params.boardTag);
    reply.send({ ok: true });
  });

  type ReqChatSetHidden = FastifyRequest<{ Body: { profileToken?: string, hidden?: boolean }, Params: { postId: string } }>;
  fastify.post('/api/v2/chat/thread/:postId/hidden', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqChatSetHidden, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.body?.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    await db.chat.setHidden(profile.id, Number(request.params.postId), Boolean(request.body?.hidden));
    reply.send({ ok: true });
  });

  type ReqChatSetAlias = FastifyRequest<{ Body: { profileToken?: string, alias?: string | null }, Params: { postId: string } }>;
  fastify.post('/api/v2/chat/thread/:postId/alias', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqChatSetAlias, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.body?.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    await db.chat.setAlias(profile.id, Number(request.params.postId), request.body?.alias ?? null);
    reply.send({ ok: true });
  });

  type ReqChatFolders = FastifyRequest<{ Querystring: { profileToken?: string }, Params: { boardTag: string } }>;
  fastify.get('/api/v2/chat/board/:boardTag/folders', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }) },
  }, async (request: ReqChatFolders, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.query.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    const board = await db.boards.findByTag(request.params.boardTag);
    if (!board) {
      reply.status(404).send({ error: "board not found" });
      return;
    }
    const items = await db.chat.listFolders(profile.id, board.id);
    reply.send({ items });
  });

  type ReqChatCreateFolder = FastifyRequest<{ Body: { profileToken?: string, name?: string }, Params: { boardTag: string } }>;
  fastify.post('/api/v2/chat/board/:boardTag/folders', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }) },
  }, async (request: ReqChatCreateFolder, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.body?.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    const board = await db.boards.findByTag(request.params.boardTag);
    if (!board) {
      reply.status(404).send({ error: "board not found" });
      return;
    }
    const name = String(request.body?.name ?? "").trim();
    if (!name) {
      reply.status(400).send({ error: "folder name is required" });
      return;
    }
    const item = await db.chat.createFolder(profile.id, board.id, name);
    reply.send({ item });
  });

  type ReqChatRenameFolder = FastifyRequest<{ Body: { profileToken?: string, name?: string }, Params: { folderId: string } }>;
  fastify.put('/api/v2/chat/folder/:folderId', {
    schema: { params: jsonSchema({ folderId: positiveIntString }) },
  }, async (request: ReqChatRenameFolder, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.body?.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    const name = String(request.body?.name ?? "").trim();
    if (!name) {
      reply.status(400).send({ error: "folder name is required" });
      return;
    }
    const folder = await db.chat.renameFolder(profile.id, Number(request.params.folderId), name);
    if (!folder) {
      reply.status(404).send({ error: "folder not found" });
      return;
    }
    reply.send({ item: folder });
  });

  type ReqChatDeleteFolder = FastifyRequest<{ Body: { profileToken?: string }, Params: { folderId: string } }>;
  fastify.delete('/api/v2/chat/folder/:folderId', {
    schema: { params: jsonSchema({ folderId: positiveIntString }) },
  }, async (request: ReqChatDeleteFolder, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.body?.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    const ok = await db.chat.deleteFolder(profile.id, Number(request.params.folderId));
    if (!ok) {
      reply.status(404).send({ error: "folder not found" });
      return;
    }
    reply.send({ ok: true });
  });

  type ReqChatAssignFolder = FastifyRequest<{ Body: { profileToken?: string, folderId?: number | null }, Params: { postId: string } }>;
  fastify.post('/api/v2/chat/thread/:postId/folder', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqChatAssignFolder, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.body?.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    await db.chat.assignThreadFolder(profile.id, Number(request.params.postId), request.body?.folderId ?? null);
    reply.send({ ok: true });
  });

  type ReqChatOwnPost = FastifyRequest<{ Body: { profileToken?: string, threadId?: number, postId?: number } }>;
  fastify.post('/api/v2/chat/own_post', async (request: ReqChatOwnPost, reply) => {
    const profile = await db.chat.profileByToken(getProfileToken(request, request.body?.profileToken));
    if (!profile) {
      reply.status(401).send({ error: "invalid profile token" });
      return;
    }
    const threadId = Number(request.body?.threadId);
    const postId = Number(request.body?.postId);
    if (!Number.isFinite(threadId) || threadId <= 0 || !Number.isFinite(postId) || postId <= 0) {
      reply.status(400).send({ error: "threadId and postId are required" });
      return;
    }
    await db.chat.addOwnPost(profile.id, threadId, postId);
    reply.send({ ok: true });
  });
};
