import "reflect-metadata";
import { ApiAppModule } from "@/app/api.app.module";
import { ensureChatPassphraseSalt, ensureDatabaseUrl, printHelpIfRequested, versionLine } from "@/app/entrypoint.utils";
import { requestForceSync } from "@/ipc/client";
import { logger } from "@/core/logger";

/**
 * REST API entry (process 1 of 2).
 *
 * Serves HTTP only; all database writes from the upstream API live in the
 * sync process (src/sync.ts). force_sync requests are delegated to it over
 * a Unix domain socket (src/ipc/). See src/app/app.abstract.ts for the
 * shared process lifecycle contract.
 */

ensureDatabaseUrl();
ensureChatPassphraseSalt();

printHelpIfRequested([
  versionLine(),
  "",
  "REST API process. Sync runs separately:",
  "",
  "  pnpm run start:sync      full sync loop + force_sync IPC server",
  "  pnpm run start           this process (REST API only)",
  "",
  "For configuration look at .env.example file",
]);

new ApiAppModule({ sync: { requestForceSync } })
  .run()
  .catch((err) => {
    logger.error(`API process failed: ${err}`);
    process.exit(1);
  });
