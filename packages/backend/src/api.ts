import "reflect-metadata";
import { bootstrapApi } from "./app/bootstrap";
import { logger } from "@/core/logger";

/**
 * REST API entry (process 1 of 2).
 *
 * Serves HTTP only; all database writes from the upstream API live in the
 * sync process (src/sync.ts). force_sync requests are delegated to it over
 * a Unix domain socket (src/ipc/). See src/app/bootstrap.ts for the full
 * startup story.
 */

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL environment variable is required!");
  process.exit(1);
}

if (process.argv.includes("--help")) {
  const help = [
    `${process.env.npm_package_name}@${process.env.npm_package_version}`,
    "",
    "REST API process. Sync runs separately:",
    "",
    "  pnpm run start:sync      full sync loop + force_sync IPC server",
    "  pnpm run start           this process (REST API only)",
    "",
    "For configuration look at .env.example file",
  ];
  console.log(help.join("\n"));
  process.exit(0);
}

bootstrapApi().catch((err) => {
  logger.error(`API process failed: ${err}`);
  process.exit(1);
});
