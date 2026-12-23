import { FastifyInstance } from "fastify";
import { ForceSyncBusyError, ForceSyncUnavailableError } from "@/ipc/client";
import { getJournalSecret } from "@/core/config";
import { logger } from "@/core/logger";
import { secretsEqual } from "@/core/utils/timingSafeEqual";
import { SlidingWindowRateLimiter } from "@/core/utils/slidingWindowRateLimiter";
import type { JournalOp } from "@/core/db/journal/journal.types";
import { journalQuerySchema } from "./util.schemas";
import type { ReqForceSync, ReqJournal, UtilRouteDeps } from "./util.types";

/** Per-IP cap: enough for a poster waiting on their own reply, not a sync flood. */
const FORCE_SYNC_MAX_PER_WINDOW = 30;
const FORCE_SYNC_WINDOW_MS = 60_000;

const parsePositiveThreadId = (raw: unknown): number | null => {
  if (raw === undefined || raw === null || raw === "") return null;
  const threadId = typeof raw === "string" ? Number(raw.trim()) : Number(raw);
  if (!Number.isInteger(threadId) || threadId <= 0) return null;
  return threadId;
};

/**
 * Util module routes: the health probe, on-demand force_sync delegation and
 * the sync change journal read endpoint. The health probe (former health
 * module) and force_sync are merged here; /metrics and /util/la were removed.
 */
export const bindUtilRoutes = (fastify: FastifyInstance, deps: UtilRouteDeps) => {
  const { requestForceSync, health, journal, notifyRevalidate } = deps;
  const forceSyncLimiter = new SlidingWindowRateLimiter(FORCE_SYNC_MAX_PER_WINDOW, FORCE_SYNC_WINDOW_MS);

  // Liveness/readiness probe. No auth: it must stay reachable for load
  // balancers and uptime checks. Reports database connectivity as well.
  fastify.get("/api/v2/health", async (_request, reply) => {
    const result = await health.check();
    if (!result.ok) {
      reply.status(503);
    }
    reply.send(result);
  });

  fastify.post('/api/v2/util/force_sync', async (request: ReqForceSync, reply) => {
    if (!forceSyncLimiter.tryConsume(request.ip ?? "unknown")) {
      reply.code(429).send({ ok: false, error: "too many force_sync requests" });
      return;
    }

    const threadId = parsePositiveThreadId(request.body?.thread_id);
    if (threadId == null) {
      reply.code(400).send({ ok: false, error: "thread_id is required" });
      return;
    }

    try {
      if (requestForceSync) {
        await requestForceSync(threadId);
        // Best-effort: drop the frontend's stale ISR cache for this thread
        // and its board so a freshly synced reply shows up immediately.
        // Never fails force_sync — the webhook swallows its own errors and
        // the frontend ISR TTL is the fallback.
        if (notifyRevalidate) {
          try {
            await notifyRevalidate(threadId);
          } catch (err) {
            logger.warn(
              `[force_sync] revalidate webhook failed for thread ${threadId}: ${
                err instanceof Error ? err.message : String(err)
              }`,
            );
          }
        }
      } else {
        reply.code(503).send({ ok: false, error: "sync is not available" });
        return;
      }
      reply.send({ ok: true });
    } catch (err) {
      if (err instanceof ForceSyncBusyError) {
        // Sync process is mid-full-sync: answer honestly instead of 500.
        reply.code(503);
        reply.header("Retry-After", "60");
        reply.send({ ok: false, error: "primary busy" });
        return;
      }
      if (err instanceof ForceSyncUnavailableError) {
        // Sync process is down or not listening yet.
        reply.code(503).send({ ok: false, error: "sync is not available" });
        return;
      }
      logger.error(err);
      reply.code(500).send({ ok: false, error: "internal server error" });
    }
  });

  // Sync change journal: paginated, filterable listing (newest first).
  // Every filter is optional; when omitted it is not applied. `limit`
  // defaults to 100 (see DEFAULT_JOURNAL_PAGE_LIMIT in the repository).
  fastify.get('/api/v2/util/journal', {
    schema: { querystring: journalQuerySchema },
  }, async (request: ReqJournal, reply) => {
    const provided = request.headers["x-journal-secret"];
    const secret = typeof provided === "string" ? provided : undefined;
    if (!secretsEqual(secret, getJournalSecret())) {
      reply.status(401).send({ ok: false, error: "unauthorized" });
      return;
    }

    const q = request.query;
    reply.send(
      await journal.list({
        tableName: q.table_name || undefined,
        op: q.op as JournalOp | undefined,
        syncRunId: q.sync_run_id || undefined,
        recordKey: q.record_key || undefined,
        createdFrom: q.created_from !== undefined ? Number(q.created_from) : undefined,
        createdTo: q.created_to !== undefined ? Number(q.created_to) : undefined,
        offset: q.offset !== undefined ? Number(q.offset) : undefined,
        limit: q.limit !== undefined ? Number(q.limit) : undefined,
        excludeUpdatedAt: q.exclude_updated_at !== "false",
      }),
    );
  });
};
