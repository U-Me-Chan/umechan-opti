import type { FastifyInstance } from "fastify";
import type { DataSource } from "typeorm";
import type { Container } from "../../app/container";
import { Tokens } from "../../app/tokens";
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
    Tokens.HealthService,
    async (c) => new HealthService(await c.resolve<DataSource>(Tokens.DataSource)),
  );
  const health = await container.resolve<HealthService>(Tokens.HealthService);
  bindHealthRoutes(fastify, health);
};