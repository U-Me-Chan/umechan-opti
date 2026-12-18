import { FastifyInstance } from "fastify";
import { boardTagSchema, jsonSchema, positiveIntString } from "@/core/validation";
import { getProfileToken } from "@/modules/chat/chat.cookies";
import { threadsQuerySchema } from "./boards.schemas";
import type { BoardsService } from "./boards.service";
import type {
  ReqBoard,
  ReqBoardThreads,
  ReqBoardsList,
  ReqFeed,
  ReqPostById,
  ReqThread,
} from "./boards.types";

/** Thin HTTP layer: schema validation, request parsing, service calls. */
export const bindBoardsRoutes = (fastify: FastifyInstance, boards: BoardsService) => {
  fastify.get('/api/v2/boards', async (request: ReqBoardsList, reply) => {
    const profileToken = getProfileToken(request, request.query.profileToken);
    reply.send(
      await boards.listBoards({ unmod: request.query.unmod !== 'true', profileToken }),
    );
  });

  fastify.get('/api/v2/board/:boardTag', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }) },
  }, async (request: ReqBoard, reply) => {
    reply.send(
      await boards.getBoard({
        unmod: request.query.unmod !== 'true',
        boardTag: request.params.boardTag,
      }),
    );
  });

  fastify.get('/api/v2/board/:boardTag/threads', {
    schema: { params: jsonSchema({ boardTag: boardTagSchema }), querystring: threadsQuerySchema },
  }, async (request: ReqBoardThreads, reply) => {
    reply.send(
      await boards.getBoardThreads({
        unmod: request.query.unmod !== 'true',
        boardTag: request.params.boardTag,
        offset: Number(request.query.offset) || undefined,
        limit: Number(request.query.limit) || undefined,
        threadSize: Number(request.query.thread_size) || undefined,
      }),
    );
  });

  fastify.get('/api/v2/thread/:postId', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqThread, reply) => {
    reply.send(
      await boards.getThread({
        unmod: request.query.unmod !== 'true',
        postId: Number(request.params.postId),
      }),
    );
  });

  fastify.get('/api/v2/post/:postId', {
    schema: { params: jsonSchema({ postId: positiveIntString }) },
  }, async (request: ReqPostById, reply) => {
    reply.send(
      await boards.getPost({
        unmod: request.query.unmod !== 'true',
        postId: Number(request.params.postId),
      }),
    );
  });

  fastify.get('/api/v2/feed', {
    schema: { querystring: threadsQuerySchema },
  }, async (request: ReqFeed, reply) => {
    reply.send(
      await boards.getFeed({
        unmod: request.query.unmod !== 'true',
        offset: Number(request.query.offset) || undefined,
        limit: Number(request.query.limit) || undefined,
        threadSize: Number(request.query.thread_size) || undefined,
      }),
    );
  });
};
