import type { FastifyInstance } from "fastify";
import type { Container } from "../../app/container";
import { Tokens } from "../../app/tokens";
import type { DbConnection } from "../../core/db/connection";
import { ChatService } from "./chat.service";
import { bindChatRoutes } from "./chat.routes";

type ChatRepository = DbConnection["chat"];
type BoardsRepository = DbConnection["boards"];

/**
 * Chat module: provides ChatService (chat repo + boards repo for tag
 * lookups) and binds the chat routes. The identify rate limiter lives
 * inside the service (per-instance sliding window).
 */
export const registerChatModule = async (
  fastify: FastifyInstance,
  container: Container,
): Promise<void> => {
  container.provide(
    Tokens.ChatService,
    async (c) =>
      new ChatService(
        await c.resolve<ChatRepository>(Tokens.ChatRepo),
        await c.resolve<BoardsRepository>(Tokens.BoardsRepo),
      ),
  );
  const chat = await container.resolve<ChatService>(Tokens.ChatService);
  bindChatRoutes(fastify, chat);
};