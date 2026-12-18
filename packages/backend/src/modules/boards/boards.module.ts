import type { FastifyInstance } from "fastify";
import type { Container } from "../../app/container";
import { Tokens } from "../../app/tokens";
import type { DbConnection } from "../../core/db/connection";
import { BoardsService } from "./boards.service";
import { bindBoardsRoutes } from "./boards.routes";

type ApiQueries = DbConnection["apis"];
type ChatRepository = DbConnection["chat"];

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