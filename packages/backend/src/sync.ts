import "reflect-metadata";
import { SyncAppModule } from "@/app/sync.app.module";
import { ensureDatabaseUrl, printHelpIfRequested, versionLine } from "@/app/entrypoint.utils";
import { logger } from "@/core/logger";

/**
 * Sync entry (process 2 of 2).
 *
 * Owns the full sync loop (initial + periodic) and the force_sync IPC
 * server the REST API process talks to over a Unix domain socket (src/ipc/).
 * All upstream-API writes go through this process. See
 * src/app/app.abstract.ts for the shared process lifecycle contract.
 */

ensureDatabaseUrl();

printHelpIfRequested([
  versionLine(),
  "",
  "Sync process: full sync loop + force_sync IPC server.",
  "The REST API runs separately:",
  "",
  "  pnpm run start                    REST API process",
  "  pnpm run start:sync               this process (full sync)",
  "  pnpm run start:sync -- --no-full-sync   disable full sync (IPC only)",
  "",
  "For configuration look at .env.example file",
]);

new SyncAppModule()
  .run()
  .catch((err) => {
    logger.error(`Sync process failed: ${err}`);
    process.exit(1);
  });
