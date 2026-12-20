import type { FastifyInstance } from "fastify";
import type { DataSource } from "typeorm";
import type { Container } from "@/core/di/container";
import { DITokens } from "@/core/di/tokens";
import { frontendRevalidateUrl, revalidateSecret } from "@/core/config";
import type { DbConnection } from "@/core/db/db.types";
import type { ApiServerSyncOptions } from "@/app/app.types";
import { HealthService } from "./health.service";
import { createRevalidateWebhook } from "./revalidateWebhook";
import type { JournalRepository } from "./util.types";
import { bindUtilRoutes } from "./util.routes";

/**
 * Util module: health probe + force_sync + sync change journal read endpoint.
 * Merges the former health module into util. Sync delegation comes from the
 * composition root (api.app.module options); the health service is wired to
 * the shared DataSource and the journal repository resolves lazily from the
 * db connection.
 */
export const registerUtilModule = async (
  fastify: FastifyInstance,
  container: Container,
  sync: ApiServerSyncOptions = {},
): Promise<void> => {
  container.provide(
    DITokens.HealthService,
    async (c) => new HealthService(await c.resolve<DataSource>(DITokens.DataSource)),
  );
  const health = await container.resolve<HealthService>(DITokens.HealthService);
  const journal = await container.resolve<JournalRepository>(DITokens.JournalRepo);
  const db = await container.resolve<DbConnection>(DITokens.Db);
  const notifyRevalidate = createRevalidateWebhook({
    posts: db.posts,
    boards: db.boards,
    url: frontendRevalidateUrl,
    secret: revalidateSecret,
  });
  bindUtilRoutes(fastify, { ...sync, health, journal, notifyRevalidate });
};
