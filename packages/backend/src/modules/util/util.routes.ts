import { FastifyInstance } from "fastify";
import type { ApiServerSyncOptions } from "@/app/app.types";
import { ForceSyncBusyError, ForceSyncUnavailableError } from "@/ipc/client";
import { logger } from "@/core/logger";
import os from "node:os";
import type { MetricsService } from "./metrics.service";
import type { ReqForceSync } from "./util.types";

export const bindUtilRoutes = (
  fastify: FastifyInstance,
  sync: ApiServerSyncOptions,
  metrics: MetricsService,
) => {
  const { requestForceSync } = sync;

  fastify.post('/api/v2/util/force_sync', async (request: ReqForceSync, reply) => {
    const raw = request.body?.thread_id;
    const threadId =
      raw === undefined || raw === null || raw === ""
        ? NaN
        : typeof raw === "string"
          ? Number(raw.trim())
          : Number(raw);
    try {
      if (Number.isFinite(threadId) && threadId > 0) {
        if (requestForceSync) {
          await requestForceSync(threadId);
        } else {
          reply.code(503).send({ ok: false, error: "sync is not available" });
          return;
        }
      }
      reply.send({ ok: true });
    } catch (err) {
      if (err instanceof ForceSyncBusyError) {
        // Sync process is mid-full-sync: answer honestly instead of 500.
        reply.code(503);
        reply.header("Retry-After", "60");
        reply.send({ ok: false, error: "primary busy" });
        return;
      }
      if (err instanceof ForceSyncUnavailableError) {
        // Sync process is down or not listening yet.
        reply.code(503).send({ ok: false, error: "sync is not available" });
        return;
      }
      logger.error(err);
      reply.code(500).send({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  fastify.get('/api/v2/util/la', async (_req, reply) => {
    const load = os.loadavg()[0];
    const [a = "0", b = "00"] = load.toFixed(2).split(".");
    reply.send({ la: `${a.padStart(2, "0")}.${(b || "00").padEnd(2, "0")}` });
  });

  fastify.addHook('onRequest', (request, reply, done) => {
    if (request.url.endsWith('/metrics')) {
      done();
    } else {
      metrics.count();
      done();
    }
  });

  fastify.get('/metrics', async (request, reply) => {
    try {
      if (request.headers['authorization'] !== process.env.METRICS_PASSWORD) {
        reply.code(404);
        reply.send();
        return;
      }

      const requests = metrics.readAndReset();
      const responseString = [
        '# HELP epds_http_requests Number of all HTTP requests',
        '# TYPE epds_http_requests gauge',
        `epds_http_requests ${requests}`,
      ].join('\n');

      reply.headers({ 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
      reply.send(responseString);
    } catch (err: unknown) {
      logger.error(err);
      reply.code(404);
      reply.send();
    }
  })
};
