import { getChatPassphraseSalt } from "@/core/config";

/**
 * Shared entrypoint helpers for the process entries (src/api.ts, src/sync.ts).
 *
 * Both entries fail fast on a missing DATABASE_URL and support `--help`;
 * the mechanics live here so each entry only owns its own help text.
 */

/** Exit(1) with a clear message when DATABASE_URL is not set. */
export function ensureDatabaseUrl(): void {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL environment variable is required!");
    process.exit(1);
  }
}

/** Exit(1) when production is missing CHAT_PASSPHRASE_SALT. */
export function ensureChatPassphraseSalt(): void {
  try {
    getChatPassphraseSalt();
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

/** Print the help text and exit(0) when `--help` was passed. */
export function printHelpIfRequested(helpLines: string[]): void {
  if (!process.argv.includes("--help")) {
    return;
  }
  console.log(helpLines.join("\n"));
  process.exit(0);
}

/** Version line shared by all entrypoint help texts. */
export function versionLine(): string {
  return `${process.env.npm_package_name}@${process.env.npm_package_version}`;
}
