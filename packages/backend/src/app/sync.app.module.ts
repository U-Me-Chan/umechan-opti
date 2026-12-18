import { createDbConnection } from "@/core/db/connection";
import {
  fullSyncIntervalSeconds,
  pissykakaApi,
  syncSocketPath,
} from "@/core/config";
import { logger } from "@/core/logger";
import { measureTime } from "@/core/utils/measureTime";
import { sleepUntil } from "@/core/utils/sleep";
import { createSyncLock } from "@/core/utils/syncLock";
import { createSyncService } from "@/modules/sync";
import type { CreateSyncServiceReturn } from "@/modules/sync";
import type { SyncLock } from "@/core/utils/syncLock";
import { startForceSyncServer } from "@/ipc/server";
import { registerShutdown } from "./lifecycle";
import type { AppFlags } from "./app.types";

/**
 * Composition root of the sync process (process 2 of 2).
 *
 * Owns the full sync loop (initial + periodic) and the force_sync IPC
 * server the REST API process talks to over a Unix domain socket
 * (src/ipc/). All upstream-API writes go through this process. See the
 * startup-story map in api.app.module.ts.
 */

/** CLI flags of the sync process. */
export const parseSyncFlags = (): AppFlags => ({
  noFullSync: process.argv.includes("--no-full-sync"),
});

/**
 * Initial full sync, then a periodic one every `fullSyncIntervalSeconds`.
 * Every run goes through `lock`, so it never overlaps with force_sync work.
 */
export const runSyncLoop = async (
  flags: Pick<AppFlags, "noFullSync">,
  syncService: CreateSyncServiceReturn,
  lock: SyncLock,
  opts?: { shouldStop?: () => boolean },
) => {
  if (flags.noFullSync) {
    logger.info("--no-full-sync flag provided, sync loop idle");
    return;
  }

  const run = lock;
  const fullSyncIntervalMs = fullSyncIntervalSeconds * 1000;

  logger.info("Running initial full sync...");
  measureTime("fetch_all", "start");
  try {
    await run(() => syncService.updateAll());
    logger.info(`Initial full sync ended with ${measureTime("fetch_all", "end")}ms`);
  } catch (e) {
    logger.error(`Error in initial full sync: ${e}`);
  }

  while (!opts?.shouldStop?.()) {
    logger.info(`Sleeping ${fullSyncIntervalMs}ms before next full sync`);
    await sleepUntil(fullSyncIntervalMs, opts?.shouldStop ?? (() => false));
    if (opts?.shouldStop?.()) {
      break;
    }
    try {
      logger.info("Running periodic full sync...");
      measureTime("full_sync", "start");
      await run(() => syncService.updateAll());
      logger.info(`Periodic full sync ended with ${measureTime("full_sync", "end")}ms`);
    } catch (e) {
      logger.error(`Error in periodic full sync: ${e}`);
    }
  }
};

/** Assemble the sync process and keep it running until a shutdown signal. */
export const bootstrapSync = async (flags: AppFlags): Promise<void> => {
  // Step 1: open the database (runs pending migrations unless SKIP_MIGRATIONS=1).
  await createDbConnection();

  // Step 2: sync service + force_sync IPC server for the API process.
  const syncService = await createSyncService(pissykakaApi);
  const lock = createSyncLock();
  const server = await startForceSyncServer({
    socketPath: syncSocketPath,
    syncService,
    lock,
  });

  // Step 3: graceful shutdown stops the loop after the current operation
  // and closes the IPC server before exiting.
  let stopped = false;
  registerShutdown(async () => {
    stopped = true;
    await server.close();
  });

  // Step 4: initial + periodic full sync.
  await runSyncLoop(flags, syncService, lock, { shouldStop: () => stopped });
};
