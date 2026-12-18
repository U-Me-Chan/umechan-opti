import "reflect-metadata";
import { bootstrapSync, parseSyncFlags } from "./app/bootstrap";
import { logger } from "@/core/logger";

/**
 * Sync entry (process 2 of 2).
 *
 * Owns the full sync loop (initial + periodic) and the force_sync IPC
 * server the REST API process talks to over a Unix domain socket (src/ipc/).
 * All upstream-API writes go through this process. See src/app/bootstrap.ts
 * for the full startup story.
 */

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL environment variable is required!");
  process.exit(1);
}

if (process.argv.includes("--help")) {
  const help = [
    `${process.env.npm_package_name}@${process.env.npm_package_version}`,
    "",
    "Sync process: full sync loop + force_sync IPC server.",
    "The REST API runs separately:",
    "",
    "  pnpm run start                    REST API process",
    "  pnpm run start:sync               this process (full sync)",
    "  pnpm run start:sync -- --no-full-sync   disable full sync (IPC only)",
    "",
    "For configuration look at .env.example file",
  ];
  console.log(help.join("\n"));
  process.exit(0);
}

bootstrapSync(parseSyncFlags()).catch((err) => {
  logger.error(`Sync process failed: ${err}`);
  process.exit(1);
});
