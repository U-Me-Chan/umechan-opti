import type { FastifyInstance } from "fastify";
import { MediaService } from "./media.service";
import { bindMediaRoutes } from "./media.routes";

/** Media module: serves downloaded media files. Stateless - no DI needed. */
export const registerMediaModule = (fastify: FastifyInstance): void => {
  bindMediaRoutes(fastify, new MediaService());
};
