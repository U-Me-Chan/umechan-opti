import { createSyncService } from "../modules/sync";
import type { CreateSyncServiceReturn } from "../modules/sync";
import type { SyncLock } from "../cluster/syncLock";
import { buildApp, type AppModule } from "./app.module";
import {
  apiDefaultListenHost,
  apiDefaultListenPort,
  fullSyncIntervalSeconds,
  pissykakaApi,
} from "../core/config";
import { logger } from "../core/logger";
import { measureTime } from "../core/utils/measureTime";
import { sleepUntil } from "../core/utils/sleep";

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

export type AppFlags = {
  noFullSync: boolean;
  noApiServer: boolean;
};

export const parseAppFlags = (): AppFlags => ({
  noFullSync: process.argv.includes("--no-full-sync"),
  noApiServer: process.argv.includes("--no-api-server"),
});

export const runApi = async (opts?: {
  syncService?: CreateSyncServiceReturn;
  /** Cluster workers: API only, no sync service (full sync lives in primary). */
  apiOnly?: boolean;
  /** Cluster workers: delegate force_sync to primary via IPC. */
  requestForceSync?: (threadId: number) => Promise<void>;
  listenPort?: number;
  listenHost?: string;
}) => {
  const syncService =
    opts?.syncService ?? (opts?.apiOnly ? undefined : await createSyncService(pissykakaApi));
  const app = await buildApp({
    listenPort: opts?.listenPort ?? apiDefaultListenPort,
    listenHost: opts?.listenHost ?? apiDefaultListenHost,
    sync: { syncService, requestForceSync: opts?.requestForceSync },
  });
  await app.startListen();
  // Graceful shutdown (cluster workers): stop accepting requests, then exit.
  registerShutdown(async () => {
    await app.shutdown();
  });
};

export const runSyncLoop = async (
  flags: Pick<AppFlags, "noFullSync">,
  syncService?: CreateSyncServiceReturn,
  withSyncLock?: SyncLock,
  opts?: { shouldStop?: () => boolean },
) => {
  if (flags.noFullSync) {
    logger.info("--no-full-sync flag provided, sync loop idle");
    return;
  }

  const { updateAll } = syncService ?? (await createSyncService(pissykakaApi));
  const run = withSyncLock ?? (<T>(fn: () => Promise<T>) => fn());
  const fullSyncIntervalMs = fullSyncIntervalSeconds * 1000;

  logger.info("Running initial full sync...");
  measureTime("fetch_all", "start");
  try {
    await run(() => updateAll());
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
      await run(() => updateAll());
      logger.info(`Periodic full sync ended with ${measureTime("full_sync", "end")}ms`);
    } catch (e) {
      logger.error(`Error in periodic full sync: ${e}`);
    }
  }
};

export const runMonolith = async (flags: AppFlags) => {
  logger.info("Starting app...");

  let stopped = false;
  const syncService = await createSyncService(pissykakaApi);
  let app: AppModule | undefined;

  if (!flags.noApiServer) {
    app = await buildApp({
      listenPort: apiDefaultListenPort,
      listenHost: apiDefaultListenHost,
      sync: { syncService },
    });
    await app.startListen();
  }

  // Graceful shutdown: stop the sync loop after the current operation and
  // drain in-flight HTTP requests before exiting.
  registerShutdown(async () => {
    stopped = true;
    if (app) await app.shutdown();
  });

  await runSyncLoop(flags, syncService, undefined, { shouldStop: () => stopped });
};
