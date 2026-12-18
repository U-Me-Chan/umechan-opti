import type { FastifyInstance } from "fastify";
import type { Container } from "@/core/di/container";
import { DITokens } from "@/core/di/tokens";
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
    DITokens.BoardsService,
    async (c) =>
      new BoardsService(
        await c.resolve<ApiQueries>(DITokens.ApiQueriesRepo),
        await c.resolve<ChatRepository>(DITokens.ChatRepo),
      ),
  );
  const boards = await container.resolve<BoardsService>(DITokens.BoardsService);
  bindBoardsRoutes(fastify, boards);
};
