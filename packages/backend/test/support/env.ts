import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Side-effect module: configures a hermetic test environment BEFORE any
 * production module reads process.env (dataSource, config, storage, ...).
 *
 * IMPORTANT: every test file must import this module (directly or via
 * @test/support/db) as its FIRST import, before importing anything from src
 * that transitively imports db/dataSource or core/config.
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `epds-test-${process.pid}-`));

process.env.DATABASE_URL = `file:${path.join(tmpDir, "test.db")}`;
process.env.MEDIA_DATA_DIR = path.join(tmpDir, "media-data");
process.env.API_PUBLIC_BASE_URL = "http://localhost:3000/api";
process.env.IGNORED_BOARD_TAGS = "ignored";
process.env.BANNED_BOARD_TAGS = "banned";
process.env.FETCH_ENTITIES_FROM_API_BASE_LIMIT = "10";
process.env.JOURNAL_SECRET = "test-journal-secret";
process.env.CORS_ORIGINS = "http://localhost:3040,http://127.0.0.1:3040";

process.once("exit", () => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // best-effort cleanup
  }
});

export const testTmpDir = tmpDir;
