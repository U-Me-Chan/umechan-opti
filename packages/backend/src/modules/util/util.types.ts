import type { FastifyRequest } from "fastify";
import type { ApiServerSyncOptions } from "@/app/app.types";
import type { DbConnection } from "@/core/db/db.types";
import type { HealthService } from "./health.service";

export type ForceSyncBody = { thread_id?: number | string };

/** HTTP request shape for the force_sync route. */
export type ReqForceSync = FastifyRequest<{ Body: ForceSyncBody }>;

/** Health probe result (moved from the former health module). */
export type HealthCheckResult = { ok: true; db: "up" } | { ok: false; db: "down" };

/** Journal repository slice (resolved via DITokens.JournalRepo). */
export type JournalRepository = DbConnection["journal"];

/**
 * Dependencies of the util routes: force_sync delegation (optional), the
 * health probe service and the journal repository.
 */
export type UtilRouteDeps = ApiServerSyncOptions & {
  health: HealthService;
  journal: JournalRepository;
};

/** HTTP querystring shape for the journal route (all values arrive as strings). */
export type ReqJournal = FastifyRequest<{
  Querystring: {
    table_name?: string;
    op?: string;
    sync_run_id?: string;
    record_key?: string;
    created_from?: string;
    created_to?: string;
    offset?: string;
    limit?: string;
    exclude_updated_at?: string;
  };
}>;
