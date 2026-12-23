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

/** Repository slice the revalidation webhook reads (DITokens.PostsRepo/BoardsRepo). */
export type RevalidateWebhookDeps = {
  posts: Pick<DbConnection["posts"], "getBoardIdById">;
  boards: Pick<DbConnection["boards"], "findById">;
};

/**
 * Best-effort force_sync → frontend cache invalidation. Implementations must
 * never throw: a failing webhook must not turn a successful force_sync into an
 * error response (the frontend ISR TTL is the fallback).
 */
export type NotifyRevalidate = (threadId: number) => Promise<void>;

/**
 * Dependencies of the util routes: force_sync delegation (optional), the
 * health probe service, the journal repository and the optional frontend
 * revalidation webhook.
 */
export type UtilRouteDeps = ApiServerSyncOptions & {
  health: HealthService;
  journal: JournalRepository;
  notifyRevalidate?: NotifyRevalidate;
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
