import type { FastifyRequest } from "fastify";

export type ForceSyncBody = { thread_id?: number | string };

/** HTTP request shape for the force_sync route. */
export type ReqForceSync = FastifyRequest<{ Body: ForceSyncBody }>;
