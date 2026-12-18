import type { FastifyInstance } from "fastify";
import type { HealthService } from "./health.service";

/**
 * Liveness/readiness probe. No auth: it must stay reachable for load
 * balancers and uptime checks. Reports database connectivity as well.
 */
export const bindHealthRoutes = (fastify: FastifyInstance, health: HealthService) => {
  fastify.get("/api/v2/health", async (_request, reply) => {
    const result = await health.check();
    if (!result.ok) {
      reply.status(503);
    }
    reply.send(result);
  });
};
