import type { FastifyInstance } from "fastify";
import type { Container } from "../../app/container";
import { Tokens } from "../../app/tokens";
import type { ApiServerSyncOptions } from "../../app/syncOptions";
import { MetricsService } from "./metrics.service";
import { bindUtilRoutes } from "./util.routes";

/**
 * Util module: force-sync + load average endpoints and the /metrics gauge.
 * Sync delegation comes from the composition root (app.module options).
 */
export const registerUtilModule = (
  fastify: FastifyInstance,
  container: Container,
  sync: ApiServerSyncOptions = {},
): void => {
  const metrics = new MetricsService();
  container.provide(Tokens.MetricsService, () => metrics);
  bindUtilRoutes(fastify, sync, metrics);
};