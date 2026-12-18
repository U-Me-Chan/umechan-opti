import { randomUUID } from "crypto";
import type { Worker } from "node:cluster";
import type { CreateSyncServiceReturn } from "@/modules/sync";
import { logger } from "@/core/logger";
import type {
  ForceSyncRequest,
  ForceSyncResponse,
  SyncLock,
} from "./cluster.types";

const FORCE_SYNC_IPC_TIMEOUT_MS = 120_000;

/**
 * How long a force_sync request may stay queued behind a running sync on
 * the primary before we answer "busy" instead of letting the worker hit
 * its 120s IPC timeout (which surfaces as an opaque 500).
 */
export const FORCE_SYNC_LOCK_WAIT_MS = 30_000;

/** Rejected by requestForceSyncFromPrimary when the primary answers busy. */
export class ForceSyncBusyError extends Error {
  constructor() {
    super("force_sync primary is busy (full sync in progress)");
    this.name = "ForceSyncBusyError";
  }
}

const isForceSyncRequest = (msg: unknown): msg is ForceSyncRequest =>
  typeof msg === "object" &&
  msg !== null &&
  (msg as ForceSyncRequest).type === "force_sync" &&
  typeof (msg as ForceSyncRequest).id === "string" &&
  typeof (msg as ForceSyncRequest).threadId === "number";

export const requestForceSyncFromPrimary = (threadId: number): Promise<void> =>
  new Promise((resolve, reject) => {
    if (!process.send) {
      reject(new Error("force_sync IPC is only available in cluster workers"));
      return;
    }

    const id = randomUUID();
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("force_sync IPC timeout"));
    }, FORCE_SYNC_IPC_TIMEOUT_MS);

    const onMessage = (msg: unknown) => {
      const response = msg as ForceSyncResponse;
      if (response?.type !== "force_sync_result" || response.id !== id) {
        return;
      }
      cleanup();
      if (response.ok) {
        resolve();
        return;
      }
      if (response.busy) {
        reject(new ForceSyncBusyError());
        return;
      }
      reject(new Error(response.error ?? "force_sync failed on primary"));
    };

    const cleanup = () => {
      clearTimeout(timer);
      process.off("message", onMessage);
    };

    process.on("message", onMessage);
    process.send!({ type: "force_sync", id, threadId } satisfies ForceSyncRequest);
  });

export const handleForceSyncMessage = (
  worker: Worker,
  msg: unknown,
  syncService: CreateSyncServiceReturn | undefined,
  withSyncLock: SyncLock,
) => {
  if (!isForceSyncRequest(msg)) {
    return;
  }

  let settled = false;
  let started = false;

  // Honest busy signal: if the request is still queued behind a long-running
  // sync after the grace period, tell the worker immediately (it answers
  // 503) instead of letting it time out with an opaque 500. Once the work
  // has started we let it run to completion (updatePartial is quick and the
  // worker's own IPC timeout still guards it).
  const timer = setTimeout(() => {
    if (settled || started) {
      return;
    }
    settled = true;
    worker.send({
      type: "force_sync_result",
      id: msg.id,
      ok: false,
      busy: true,
    } satisfies ForceSyncResponse);
  }, FORCE_SYNC_LOCK_WAIT_MS);

  void withSyncLock(async () => {
    started = true;
    if (settled) {
      return; // busy already reported; skip the now-useless work
    }
    try {
      if (!syncService) {
        throw new Error("sync is not available on this node");
      }
      logger.info(`[Cluster] force_sync thread ${msg.threadId} from worker ${worker.process.pid}`);
      await syncService.updatePartial(msg.threadId);
      settled = true;
      clearTimeout(timer);
      worker.send({
        type: "force_sync_result",
        id: msg.id,
        ok: true,
      } satisfies ForceSyncResponse);
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      logger.error(`[Cluster] force_sync failed for thread ${msg.threadId}: ${error}`);
      settled = true;
      clearTimeout(timer);
      worker.send({
        type: "force_sync_result",
        id: msg.id,
        ok: false,
        error,
      } satisfies ForceSyncResponse);
    }
  });
};
