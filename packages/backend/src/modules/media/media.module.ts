import type { FastifyInstance } from "fastify";
import type { Container } from "@/core/di/container";
import { DITokens } from "@/core/di/tokens";
import type { DbConnection } from "@/core/db/db.types";
import { MediaService } from "./media.service";
import { bindMediaRoutes } from "./media.routes";

/** Media module: serves downloaded media files, hiding private-board threads. */
export const registerMediaModule = async (
  fastify: FastifyInstance,
  container: Container,
): Promise<void> => {
  const posts = await container.resolve<DbConnection["posts"]>(DITokens.PostsRepo);
  const boards = await container.resolve<DbConnection["boards"]>(DITokens.BoardsRepo);
  bindMediaRoutes(
    fastify,
    new MediaService(async (threadId, unmod) => {
      const post = await posts.getById(threadId);
      if (!post?.boardId) return false;
      const board = await boards.findById(Number(post.boardId));
      if (!board) return false;
      return unmod || board.isPublic;
    }),
  );
};
