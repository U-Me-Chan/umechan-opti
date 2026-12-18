import type { FastifyInstance } from "fastify";
import type { Container } from "@/core/di/container";
import { DITokens } from "@/core/di/tokens";
import type { ApiServerSyncOptions } from "@/app/app.types";
import { MetricsService } from "./metrics.service";
import { bindUtilRoutes } from "./util.routes";

/**
 * Util module: force-sync + load average endpoints and the /metrics gauge.
 * Sync delegation comes from the composition root (api.app.module options).
 */
export const registerUtilModule = (
  fastify: FastifyInstance,
  container: Container,
  sync: ApiServerSyncOptions = {},
): void => {
  const metrics = new MetricsService();
  container.provide(DITokens.MetricsService, () => metrics);
  bindUtilRoutes(fastify, sync, metrics);
};
