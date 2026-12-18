import { createDbConnection } from "@/core/db/connection";
import {
  apiDefaultListenHost,
  apiDefaultListenPort,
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
import { requestForceSync } from "@/ipc/client";
import { startForceSyncServer } from "@/ipc/server";
import { buildApp } from "./app.module";
import type { AppFlags, AppModule } from "./app.types";

/**
 * Startup scenarios — the whole story in one place.
 *
 * The backend runs as TWO independent processes sharing one SQLite
 * database; they talk over a Unix domain socket (src/ipc/):
 *
 * api (src/api.ts → bootstrapApi):
 *   guard DATABASE_URL → buildApp → startListen → wireShutdown
 *   Serves REST only. force_sync requests are delegated to the sync
 *   process over the IPC socket (never blocks the event loop with sync).
 *
 * sync (src/sync.ts → bootstrapSync):
 *   guard DATABASE_URL → openDatabase (migrations) → createSyncService
 *   → startForceSyncServer → runSyncLoop (initial + periodic full sync)
 *   Owns ALL database writes from the upstream API.
 *
 * Migration policy: both entries auto-migrate on first DB open (TypeORM
 * migrations are idempotent and lock-guarded); `pnpm run migrate` and the
 * Docker init service run them explicitly. SKIP_MIGRATIONS=1 disables
 * auto-migration (consumed via core/config).
 */

/**
 * Registers SIGTERM/SIGINT handlers that run `onShutdown` once and then exit.
 * Idempotent: repeated signals are ignored.
 */
const registerShutdown = (onShutdown: () => Promise<void> | void) => {
  let shuttingDown = false;
  const handle = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`Received ${signal}, shutting down...`);
    Promise.resolve(onShutdown())
      .catch((err) => logger.error(`Error during shutdown: ${err}`))
      .finally(() => process.exit(0));
  };
  process.on("SIGTERM", () => handle("SIGTERM"));
  process.on("SIGINT", () => handle("SIGINT"));
};

export const parseSyncFlags = (): AppFlags => ({
  noFullSync: process.argv.includes("--no-full-sync"),
});

export const bootstrapApi = async (): Promise<void> => {
  const app: AppModule = await buildApp({
    listenPort: apiDefaultListenPort,
    listenHost: apiDefaultListenHost,
    sync: { requestForceSync },
  });
  await app.startListen();
  // Graceful shutdown: stop accepting requests, then exit.
  registerShutdown(async () => {
    await app.shutdown();
  });
};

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
