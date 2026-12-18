import type { FastifyInstance } from "fastify";
import type { DbConnection } from "../../core/db/connection";

/**
 * Liveness/readiness probe. No auth: it must stay reachable for load
 * balancers and uptime checks. Reports database connectivity as well.
 */
export const bindHealthRoutes = (fastify: FastifyInstance, deps: { db: DbConnection }) => {
  fastify.get("/api/v2/health", async (request, reply) => {
    try {
      await deps.db.dataSource.query("SELECT 1");
      reply.send({ ok: true, db: "up" });
    } catch {
      reply.status(503).send({ ok: false, db: "down" });
    }
  });
};