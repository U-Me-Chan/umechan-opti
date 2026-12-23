import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { isChatCookieSecure } from "@/core/config";
import { boardTagSchema, jsonSchema, positiveIntString } from "@/core/validation";
import { CHAT_COOKIE_NAME, getProfileToken } from "./chat.cookies";
import {
  aliasBodySchema,
  assignFolderBodySchema,
  chatThreadsQuerySchema,
  chatUnmodQuerySchema,
  folderNameBodySchema,
  hiddenBodySchema,
  identifyBodySchema,
  ownPostBodySchema,
} from "./chat.schemas";
import type { ChatService } from "./chat.service";
import type {
  ChatFailure,
  ReqChatAssignFolder,
  ReqChatBoardThreads,
  ReqChatCreateFolder,
  ReqChatDeleteFolder,
  ReqChatFolders,
  ReqChatIdentify,
  ReqChatMarkAllRead,
  ReqChatMarkRead,
  ReqChatOwnPost,
  ReqChatRenameFolder,
  ReqChatSetAlias,
  ReqChatSetHidden,
  ReqChatThread,
} from "./chat.types";

/** Maps a failed ChatResult to the pre-refactor { error } body. */
const sendFailure = (reply: FastifyReply, result: ChatFailure) => {
  reply.status(result.status).send({ error: result.error });
};

const isUnmod = (request: FastifyRequest): boolean =>
  (request.query as { unmod?: string } | undefined)?.unmod === "true";

/** Thin HTTP layer: schema validation, request parsing, service calls. */
export const bindChatRoutes = (fastify: FastifyInstance, chat: ChatService) => {
  fastify.post('/api/v2/chat/identify', {
    schema: { body: identifyBodySchema },
  }, async (request: ReqChatIdentify, reply) => {
    const result = await chat.identify(String(request.body?.passphrase ?? ""), request.ip ?? "unknown");
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    const cookieFlags = ["Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=31536000"];
    if (isChatCookieSecure()) {
      cookieFlags.push("Secure");
    }
    reply.header("Set-Cookie", `${CHAT_COOKIE_NAME}=${encodeURIComponent(result.data.profileToken)}; ${cookieFlags.join("; ")}`);
    reply.send({ ok: true });
  });

  fastify.get('/api/v2/chat/session', async (request, reply) => {
    const hasSession = await chat.hasSession(getProfileToken(request));
    if (!hasSession) {
      reply.status(401).send({ ok: false });
      return;
    }
    reply.send({ ok: true });
  });

  fastify.get('/api/v2/chat/board/:boardTag/threads', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }), querystring: chatThreadsQuerySchema },
  }, async (request: ReqChatBoardThreads, reply) => {
    const result = await chat.listBoardThreads(
      getProfileToken(request),
      request.params.boardTag,
      Number(request.query.offset) || 0,
      Number(request.query.limit) || undefined,
      isUnmod(request),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send(result.data);
  });

  fastify.get('/api/v2/chat/thread/:postId', {
    schema: { params: jsonSchema({ postId: positiveIntString }), querystring: chatUnmodQuerySchema },
  }, async (request: ReqChatThread, reply) => {
    const result = await chat.getThread(
      getProfileToken(request),
      Number(request.params.postId),
      isUnmod(request),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ item: result.data });
  });

  fastify.post('/api/v2/chat/thread/:postId/read', {
    schema: { params: jsonSchema({ postId: positiveIntString }), querystring: chatUnmodQuerySchema },
  }, async (request: ReqChatMarkRead, reply) => {
    const result = await chat.markThreadRead(
      getProfileToken(request),
      Number(request.params.postId),
      isUnmod(request),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  fastify.post('/api/v2/chat/board/:boardTag/read_all', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }), querystring: chatUnmodQuerySchema },
  }, async (request: ReqChatMarkAllRead, reply) => {
    const result = await chat.markAllRead(
      getProfileToken(request),
      request.params.boardTag,
      isUnmod(request),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  fastify.post('/api/v2/chat/thread/:postId/hidden', {
    schema: {
      params: jsonSchema({ postId: positiveIntString }),
      querystring: chatUnmodQuerySchema,
      body: hiddenBodySchema,
    },
  }, async (request: ReqChatSetHidden, reply) => {
    const result = await chat.setHidden(
      getProfileToken(request),
      Number(request.params.postId),
      Boolean(request.body?.hidden),
      isUnmod(request),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  fastify.post('/api/v2/chat/thread/:postId/alias', {
    schema: {
      params: jsonSchema({ postId: positiveIntString }),
      querystring: chatUnmodQuerySchema,
      body: aliasBodySchema,
    },
  }, async (request: ReqChatSetAlias, reply) => {
    const result = await chat.setAlias(
      getProfileToken(request),
      Number(request.params.postId),
      request.body?.alias ?? null,
      isUnmod(request),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  fastify.get('/api/v2/chat/board/:boardTag/folders', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }), querystring: chatUnmodQuerySchema },
  }, async (request: ReqChatFolders, reply) => {
    const result = await chat.listFolders(
      getProfileToken(request),
      request.params.boardTag,
      isUnmod(request),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ items: result.data });
  });

  fastify.post('/api/v2/chat/board/:boardTag/folders', {
    schema: {
      params: jsonSchema({ boardTag: boardTagSchema }),
      querystring: chatUnmodQuerySchema,
      body: folderNameBodySchema,
    },
  }, async (request: ReqChatCreateFolder, reply) => {
    const result = await chat.createFolder(
      getProfileToken(request),
      request.params.boardTag,
      String(request.body?.name ?? ""),
      isUnmod(request),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ item: result.data });
  });

  fastify.put('/api/v2/chat/folder/:folderId', {
    schema: { params: jsonSchema({ folderId: positiveIntString }), body: folderNameBodySchema },
  }, async (request: ReqChatRenameFolder, reply) => {
    const result = await chat.renameFolder(
      getProfileToken(request),
      Number(request.params.folderId),
      String(request.body?.name ?? ""),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ item: result.data });
  });

  fastify.delete('/api/v2/chat/folder/:folderId', {
    schema: { params: jsonSchema({ folderId: positiveIntString }) },
  }, async (request: ReqChatDeleteFolder, reply) => {
    const result = await chat.deleteFolder(
      getProfileToken(request),
      Number(request.params.folderId),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  fastify.post('/api/v2/chat/thread/:postId/folder', {
    schema: {
      params: jsonSchema({ postId: positiveIntString }),
      querystring: chatUnmodQuerySchema,
      body: assignFolderBodySchema,
    },
  }, async (request: ReqChatAssignFolder, reply) => {
    const result = await chat.assignFolder(
      getProfileToken(request),
      Number(request.params.postId),
      request.body?.folderId ?? null,
      isUnmod(request),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });

  fastify.post('/api/v2/chat/own_post', {
    schema: { querystring: chatUnmodQuerySchema, body: ownPostBodySchema },
  }, async (request: ReqChatOwnPost, reply) => {
    const result = await chat.addOwnPost(
      getProfileToken(request),
      Number(request.body?.threadId),
      Number(request.body?.postId),
      isUnmod(request),
    );
    if (!result.ok) {
      sendFailure(reply, result);
      return;
    }
    reply.send({ ok: true });
  });
};
