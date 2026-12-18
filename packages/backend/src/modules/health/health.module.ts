import type { FastifyInstance } from "fastify";
import type { DataSource } from "typeorm";
import type { Container } from "@/core/di/container";
import { DITokens } from "@/core/di/tokens";
import { HealthService } from "./health.service";
import { bindHealthRoutes } from "./health.routes";

/**
 * Health module: provides HealthService (wired to the shared DataSource)
 * and binds the probe route.
 */
export const registerHealthModule = async (
  fastify: FastifyInstance,
  container: Container,
): Promise<void> => {
  container.provide(
    DITokens.HealthService,
    async (c) => new HealthService(await c.resolve<DataSource>(DITokens.DataSource)),
  );
  const health = await container.resolve<HealthService>(DITokens.HealthService);
  bindHealthRoutes(fastify, health);
};
