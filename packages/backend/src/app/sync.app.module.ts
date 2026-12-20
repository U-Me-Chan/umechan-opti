import { createDbConnection } from "@/core/db/connection";
import {
  deepSyncIntervalSeconds,
  fullSyncIntervalSeconds,
  pissykakaApi,
  syncSocketPath,
} from "@/core/config";
import { logger } from "@/core/logger";
import { measureTime } from "@/core/utils/measureTime";
import { sleepUntil } from "@/core/utils/sleep";
import { createSyncLock } from "@/core/utils/syncLock";
import type { SyncLock } from "@/core/utils/syncLock";
import { createSyncService } from "@/modules/sync";
import type { CreateSyncServiceReturn } from "@/modules/sync";
import { startForceSyncServer } from "@/ipc/server";
import type { ForceSyncServer } from "@/ipc/server";
import type { SyncAppOptions } from "./app.types";
import { AppModule } from "./app.abstract";

/**
 * Composition root of the sync process (process 2 of 2).
 *
 * Owns the full sync loop (initial + periodic) and the force_sync IPC
 * server the REST API process talks to over a Unix domain socket
 * (src/ipc/). All upstream-API writes go through this process. See the
 * base class contract in app.abstract.ts.
 */

export class SyncAppModule extends AppModule {
  private stopped = false;
  private server?: ForceSyncServer;

  constructor(
    private readonly opts: SyncAppOptions = {
      noFullSync: process.argv.includes("--no-full-sync"),
    },
  ) {
    super();
  }

  async start(): Promise<void> {
    // Step 1: open the database (runs pending migrations unless SKIP_MIGRATIONS=1).
    await createDbConnection();

    // Step 2: sync service + force_sync IPC server for the API process.
    const syncService = await createSyncService(pissykakaApi);
    const lock = createSyncLock();
    this.server = await startForceSyncServer({
      socketPath: syncSocketPath,
      syncService,
      lock,
    });

    // Step 3: initial + periodic full sync in the background; `stop`
    // interrupts the sleep and skips the next run.
    void this.runLoop(syncService, lock);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    await this.server?.close();
  }

  /**
   * Initial full sync, then a periodic one every `fullSyncIntervalSeconds`. Every
   * `deepSyncIntervalSeconds` a deep sync (full board-index sweep, no early-stop) runs
   * to catch content drift beyond the periodic sync's horizon. Every run goes through
   * the lock, so it never overlaps with force_sync work.
   */
  private async runLoop(syncService: CreateSyncServiceReturn, lock: SyncLock): Promise<void> {
    if (this.opts.noFullSync) {
      logger.info("--no-full-sync flag provided, sync loop idle");
      return;
    }

    const run = lock;
    const fullSyncIntervalMs = fullSyncIntervalSeconds * 1000;
    const deepSyncIntervalMs = deepSyncIntervalSeconds * 1000;

    logger.info("Running initial full sync...");
    measureTime("fetch_all", "start");
    try {
      await run(() => syncService.updateAll());
      logger.info(`Initial full sync ended with ${measureTime("fetch_all", "end")}ms`);
    } catch (e) {
      logger.error(`Error in initial full sync: ${e}`);
    }

    let nextDeepSyncAt = Date.now() + deepSyncIntervalMs;

    while (!this.stopped) {
      logger.info(`Sleeping ${fullSyncIntervalMs}ms before next full sync`);
      await sleepUntil(fullSyncIntervalMs, () => this.stopped);
      if (this.stopped) {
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

      if (Date.now() >= nextDeepSyncAt) {
        try {
          logger.info("Running deep sync (full board index sweep)...");
          measureTime("deep_sync", "start");
          await run(() => syncService.updateAll({ deep: true }));
          logger.info(`Deep sync ended with ${measureTime("deep_sync", "end")}ms`);
        } catch (e) {
          logger.error(`Error in deep sync: ${e}`);
        }
        nextDeepSyncAt = Date.now() + deepSyncIntervalMs;
      }
    }
  }
}
