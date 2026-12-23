import createFastify, { type FastifyInstance } from "fastify";
import fastifyCors from "@fastify/cors";
import { apiDefaultListenHost, apiDefaultListenPort, getChatPassphraseSalt, getCorsOrigins } from "@/core/config";
import { Container } from "@/core/di/container";
import { registerDbModule } from "@/core/db/db.module";
import { logger } from "@/core/logger";
import { registerBoardsModule } from "@/modules/boards/boards.module";
import { registerChatModule } from "@/modules/chat/chat.module";
import { registerMediaModule } from "@/modules/media/media.module";
import { registerUtilModule } from "@/modules/util/util.module";
import type { ApiAppOptions } from "./app.types";
import { AppModule } from "./app.abstract";

/**
 * Composition root of the API process.
 *
 * Builds the DI container, wires the Fastify instance (CORS, error
 * "filter", 404 handler) and binds every route module. The database is
 * opened lazily on first repository resolution. `start` also listens;
 * the api.ts entry calls `run`. See app.abstract.ts for the base class contract.
 */
export class ApiAppModule extends AppModule {
  private readonly container = new Container();
  private fastifyInstance?: FastifyInstance;

  constructor(private readonly opts: ApiAppOptions = {}) {
    super();
  }

  /** Fastify instance; available after `start` (used by tests via inject). */
  get fastify(): FastifyInstance {
    if (!this.fastifyInstance) {
      throw new Error("ApiAppModule.fastify is available only after start()");
    }
    return this.fastifyInstance;
  }

  async start(): Promise<void> {
    // Fail before listen: a missing production salt would otherwise 500 on
    // the first chat identify instead of refusing to start.
    getChatPassphraseSalt();

    const fastify = createFastify();
    this.fastifyInstance = fastify;

    registerDbModule(this.container);

    const allowedOrigins = new Set(getCorsOrigins());
    fastify.register(fastifyCors, {
      origin: (origin, callback) => {
        // Non-browser clients (curl, SSR) send no Origin; cookie auth still
        // depends on the browser CORS check for credentialed XHR.
        if (!origin) {
          callback(null, true);
          return;
        }
        callback(null, allowedOrigins.has(origin));
      },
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

    await registerBoardsModule(fastify, this.container);
    logger.info("Board routes binded");

    await registerChatModule(fastify, this.container);
    logger.info("Chat routes binded");

    await registerMediaModule(fastify, this.container);
    logger.info("Media routes binded");

    await registerUtilModule(fastify, this.container, this.opts.sync ?? {});
    logger.info("Util routes binded");

    // Nest-style bootstrap: modules with onInit hooks run here, in
    // registration order (currently none; the primitive is wired for them).
    await this.lifecycle.initAll();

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
      fastify.server.listen(
        this.opts.listenPort ?? apiDefaultListenPort,
        this.opts.listenHost ?? apiDefaultListenHost,
      );
    });
  }

  async stop(): Promise<void> {
    await this.fastifyInstance?.close();
  }
}
