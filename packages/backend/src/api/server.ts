import createFastify from "fastify";
import fastifyCors from "@fastify/cors";
import { createDbConnection } from "../db/connection";
import { logger } from "../utils/logger";
import { bindBoardsRoutes } from "./routes/boards";
import { bindHealthRoutes } from "./routes/health";
import { bindMediaRoutes } from "./routes/media";
import { bindUtilRoutes } from "./routes/util";
import type { ApiServerSyncOptions } from "./syncOptions";

export const createApiServer = async (
  listenPort: number,
  listenHost: string,
  sync: ApiServerSyncOptions = {},
) => {
  const db = await createDbConnection();
  const fastify = createFastify();
  fastify.register(fastifyCors, {
    origin: true,
    credentials: true,
  });

  fastify.setErrorHandler((error: unknown, request, reply) => {
    const err = error as { statusCode?: unknown; message?: unknown };
    const rawStatus = typeof err?.statusCode === "number" ? err.statusCode : 500;
    const statusCode = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
    if (statusCode >= 500) {
      // Never leak internals to clients; details stay in the log.
      logger.error(error);
      reply.status(500).send({ ok: false, error: "internal server error" });
      return;
    }
    // Client errors are expected traffic: log at warn level without a stack.
    logger.warn(`${statusCode} ${request.method} ${request.url}: ${typeof err?.message === "string" ? err.message : "bad request"}`);
    reply
      .status(statusCode)
      .send({ ok: false, error: typeof err?.message === "string" ? err.message : "bad request" });
  });

  fastify.setNotFoundHandler((request, reply) => {
    reply.status(404).send({ ok: false, error: "not found" });
  });

  bindBoardsRoutes(fastify, db);
  logger.info("Board routes binded");

  bindMediaRoutes(fastify);
  logger.info("Media routes binded");

  bindUtilRoutes(fastify, sync);
  logger.info("Util routes binded");

  bindHealthRoutes(fastify, { db });
  logger.info("Health routes binded");

  const startListen = async () => {
    await fastify.ready();
    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => {
        fastify.server.removeListener("listening", onListening);
        logger.error(err);
        reject(err);
      };
      const onListening = () => {
        fastify.server.removeListener("error", onError);
        logger.info(`Start API server at ${JSON.stringify(fastify.server.address())}`);
        resolve();
      };
      fastify.server.once("error", onError);
      fastify.server.once("listening", onListening);
      fastify.server.listen(listenPort, listenHost);
    });
  };

  return { fastify, startListen };
};
