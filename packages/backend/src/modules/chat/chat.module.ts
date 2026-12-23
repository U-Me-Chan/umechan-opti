import type { FastifyInstance } from "fastify";
import type { Container } from "@/core/di/container";
import { DITokens } from "@/core/di/tokens";
import { ChatService } from "./chat.service";
import { bindChatRoutes } from "./chat.routes";
import type { BoardsRepository, ChatRepository, PostsRepository } from "./chat.types";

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
    DITokens.ChatService,
    async (c) =>
      new ChatService(
        await c.resolve<ChatRepository>(DITokens.ChatRepo),
        await c.resolve<BoardsRepository>(DITokens.BoardsRepo),
        await c.resolve<PostsRepository>(DITokens.PostsRepo),
      ),
  );
  const chat = await container.resolve<ChatService>(DITokens.ChatService);
  bindChatRoutes(fastify, chat);
};
