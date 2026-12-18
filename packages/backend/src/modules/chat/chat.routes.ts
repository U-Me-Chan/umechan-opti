import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { boardTagSchema, jsonSchema, positiveIntString } from "../../core/validation";
import { CHAT_COOKIE_NAME, getProfileToken } from "./chat.cookies";
import { chatThreadsQuerySchema, identifyBodySchema } from "./chat.schemas";
import type { ChatService } from "./chat.service";

/** Maps a failed ChatResult to the pre-refactor { error } body. */
const sendFailure = (reply: FastifyReply, result: { ok: false; status: number; error: string }) => {
  reply.status(result.status).send({ error: result.error });
};

/** Thin HTTP layer: schema validation, request parsing, service calls. */
export const bindChatRoutes = (fastify: FastifyInstance, chat: ChatService) => {
  type ReqChatIdentify = FastifyRequest<{ Body: { passphrase?: string } }>;
  fastify.post('/api/v2/chat/identify', {
    schema: { body: identifyBodySchema },
  }, async (request: ReqChatIdentify, reply) => {
    const result = await chat.identify(String(request.body?.passphrase ?? ""), request.ip ?? "unknown");
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    const cookieFlags = ["Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=31536000"];
    if (process.env.COOKIE_SECURE === "1") {
      cookieFlags.push("Secure");
    }
    reply.header("Set-Cookie", `${CHAT_COOKIE_NAME}=${encodeURIComponent(result.data.profileToken)}; ${cookieFlags.join("; ")}`);
    reply.send({ profileToken: result.data.profileToken, ok: true });
  });

  fastify.get('/api/v2/chat/session', async (request, reply) => {
    const hasSession = await chat.hasSession(getProfileToken(request));
    if (!hasSession) {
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
    const result = await chat.listBoardThreads(
      profileToken,
      request.params.boardTag,
      Number(request.query.offset) || 0,
      Number(request.query.limit) || undefined,
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send(result.data);
  });

  type ReqChatThread = FastifyRequest<{ Querystring: { profileToken?: string }, Params: { postId: string } }>;
  fastify.get('/api/v2/chat/thread/:postId', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqChatThread, reply) => {
    const result = await chat.getThread(
      getProfileToken(request, request.query.profileToken),
      Number(request.params.postId),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ item: result.data });
  });

  type ReqChatMarkRead = FastifyRequest<{ Body: { profileToken?: string }, Params: { postId: string } }>;
  fastify.post('/api/v2/chat/thread/:postId/read', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqChatMarkRead, reply) => {
    const result = await chat.markThreadRead(
      getProfileToken(request, request.body?.profileToken),
      Number(request.params.postId),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  type ReqChatMarkAllRead = FastifyRequest<{ Body: { profileToken?: string }, Params: { boardTag: string } }>;
  fastify.post('/api/v2/chat/board/:boardTag/read_all', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }) },
  }, async (request: ReqChatMarkAllRead, reply) => {
    const result = await chat.markAllRead(
      getProfileToken(request, request.body?.profileToken),
      request.params.boardTag,
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  type ReqChatSetHidden = FastifyRequest<{ Body: { profileToken?: string, hidden?: boolean }, Params: { postId: string } }>;
  fastify.post('/api/v2/chat/thread/:postId/hidden', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqChatSetHidden, reply) => {
    const result = await chat.setHidden(
      getProfileToken(request, request.body?.profileToken),
      Number(request.params.postId),
      Boolean(request.body?.hidden),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  type ReqChatSetAlias = FastifyRequest<{ Body: { profileToken?: string, alias?: string | null }, Params: { postId: string } }>;
  fastify.post('/api/v2/chat/thread/:postId/alias', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqChatSetAlias, reply) => {
    const result = await chat.setAlias(
      getProfileToken(request, request.body?.profileToken),
      Number(request.params.postId),
      request.body?.alias ?? null,
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  type ReqChatFolders = FastifyRequest<{ Querystring: { profileToken?: string }, Params: { boardTag: string } }>;
  fastify.get('/api/v2/chat/board/:boardTag/folders', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }) },
  }, async (request: ReqChatFolders, reply) => {
    const result = await chat.listFolders(
      getProfileToken(request, request.query.profileToken),
      request.params.boardTag,
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ items: result.data });
  });

  type ReqChatCreateFolder = FastifyRequest<{ Body: { profileToken?: string, name?: string }, Params: { boardTag: string } }>;
  fastify.post('/api/v2/chat/board/:boardTag/folders', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }) },
  }, async (request: ReqChatCreateFolder, reply) => {
    const result = await chat.createFolder(
      getProfileToken(request, request.body?.profileToken),
      request.params.boardTag,
      String(request.body?.name ?? ""),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ item: result.data });
  });

  type ReqChatRenameFolder = FastifyRequest<{ Body: { profileToken?: string, name?: string }, Params: { folderId: string } }>;
  fastify.put('/api/v2/chat/folder/:folderId', {
    schema: { params: jsonSchema({ folderId: positiveIntString }) },
  }, async (request: ReqChatRenameFolder, reply) => {
    const result = await chat.renameFolder(
      getProfileToken(request, request.body?.profileToken),
      Number(request.params.folderId),
      String(request.body?.name ?? ""),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ item: result.data });
  });

  type ReqChatDeleteFolder = FastifyRequest<{ Body: { profileToken?: string }, Params: { folderId: string } }>;
  fastify.delete('/api/v2/chat/folder/:folderId', {
    schema: { params: jsonSchema({ folderId: positiveIntString }) },
  }, async (request: ReqChatDeleteFolder, reply) => {
    const result = await chat.deleteFolder(
      getProfileToken(request, request.body?.profileToken),
      Number(request.params.folderId),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  type ReqChatAssignFolder = FastifyRequest<{ Body: { profileToken?: string, folderId?: number | null }, Params: { postId: string } }>;
  fastify.post('/api/v2/chat/thread/:postId/folder', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqChatAssignFolder, reply) => {
    const result = await chat.assignFolder(
      getProfileToken(request, request.body?.profileToken),
      Number(request.params.postId),
      request.body?.folderId ?? null,
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  type ReqChatOwnPost = FastifyRequest<{ Body: { profileToken?: string, threadId?: number, postId?: number } }>;
  fastify.post('/api/v2/chat/own_post', async (request: ReqChatOwnPost, reply) => {
    const result = await chat.addOwnPost(
      getProfileToken(request, request.body?.profileToken),
      Number(request.body?.threadId),
      Number(request.body?.postId),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });
};
