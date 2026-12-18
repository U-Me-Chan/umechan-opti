import type { FastifyInstance } from "fastify";
import type { Container } from "../../app/container";
import { Tokens } from "../../app/tokens";
import { BoardsService } from "./boards.service";
import { bindBoardsRoutes } from "./boards.routes";
import type { ApiQueries, ChatRepository } from "./boards.types";

/**
 * Boards module: provides BoardsService (API-query repo + chat repo for
 * unread counters) and binds the public read routes.
 */
export const registerBoardsModule = async (
  fastify: FastifyInstance,
  container: Container,
): Promise<void> => {
  container.provide(
    Tokens.BoardsService,
    async (c) =>
      new BoardsService(
        await c.resolve<ApiQueries>(Tokens.ApiQueriesRepo),
        await c.resolve<ChatRepository>(Tokens.ChatRepo),
      ),
  );
  const boards = await container.resolve<BoardsService>(Tokens.BoardsService);
  bindBoardsRoutes(fastify, boards);
};