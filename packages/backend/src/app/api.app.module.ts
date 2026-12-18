import createFastify from "fastify";
import fastifyCors from "@fastify/cors";
import { apiDefaultListenHost, apiDefaultListenPort } from "@/core/config";
import { registerDbModule } from "@/core/db/db.module";
import { logger } from "@/core/logger";
import { registerBoardsModule } from "@/modules/boards/boards.module";
import { registerChatModule } from "@/modules/chat/chat.module";
import { registerHealthModule } from "@/modules/health/health.module";
import { registerMediaModule } from "@/modules/media/media.module";
import { registerUtilModule } from "@/modules/util/util.module";
import { requestForceSync } from "@/ipc/client";
import type { AppModule, AppModuleOptions } from "./app.types";
import { Container } from "@/core/di/container";
import { LifecycleRegistry, registerShutdown } from "./lifecycle";

/**
 * Startup story — the whole map in one place.
 *
 * The backend runs as TWO independent processes sharing one SQLite
 * database; they talk over a Unix domain socket (src/ipc/):
 *
 * api (src/api.ts → bootstrapApi, this file):
 *   guard DATABASE_URL → buildApp → startListen → wireShutdown
 *   Serves REST only. force_sync requests are delegated to the sync
 *   process over the IPC socket (never blocks the event loop with sync).
 *
 * sync (src/sync.ts → bootstrapSync, sync.app.module.ts):
 *   guard DATABASE_URL → openDatabase (migrations) → createSyncService
 *   → startForceSyncServer → runSyncLoop (initial + periodic full sync)
 *   Owns ALL database writes from the upstream API.
 *
 * Migration policy: both entries auto-migrate on first DB open (TypeORM
 * migrations are idempotent and lock-guarded); `pnpm run migrate` and the
 * Docker init service run them explicitly. SKIP_MIGRATIONS=1 disables
 * auto-migration (consumed via core/config).
 */

/**
 * Composition root of the API process (Nest-style AppModule).
 *
 * Builds the DI container, wires the Fastify instance (CORS, error
 * "filter", 404 handler) and binds every route module. The database is
 * opened lazily on first repository resolution. The api.ts entry calls
 * `bootstrapApi`; graceful shutdown goes through `shutdown`.
 */
export const buildApp = async (opts: AppModuleOptions): Promise<AppModule> => {
  const container = new Container();
  const lifecycle = new LifecycleRegistry();

  registerDbModule(container);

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

  await registerBoardsModule(fastify, container);
  logger.info("Board routes binded");

  await registerChatModule(fastify, container);
  logger.info("Chat routes binded");

  registerMediaModule(fastify);
  logger.info("Media routes binded");

  registerUtilModule(fastify, container, opts.sync ?? {});
  logger.info("Util routes binded");

  await registerHealthModule(fastify, container);
  logger.info("Health routes binded");

  // Nest-style bootstrap: modules with onInit hooks run here, in
  // registration order (currently none; the primitive is wired for them).
  await lifecycle.initAll();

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
      fastify.server.listen(opts.listenPort, opts.listenHost);
    });
  };

  const shutdown = async () => {
    await lifecycle.shutdownAll();
    await fastify.close();
  };

  return { fastify, container, lifecycle, startListen, shutdown };
};

/** Assemble the API process and keep it running until a shutdown signal. */
export const bootstrapApi = async (): Promise<void> => {
  const app: AppModule = await buildApp({
    listenPort: apiDefaultListenPort,
    listenHost: apiDefaultListenHost,
    sync: { requestForceSync },
  });
  await app.startListen();
  // Graceful shutdown: stop accepting requests, then exit.
  registerShutdown(async () => {
    await app.shutdown();
  });
};
