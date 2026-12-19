import { DataSource } from "typeorm";
import { Board } from "./entities/Board";
import { Post } from "./entities/Post";
import { Media } from "./entities/Media";
import { Settings } from "./entities/Settings";
import { ChatProfile } from "./entities/ChatProfile";
import { ProfileThreadState } from "./entities/ProfileThreadState";
import { ChatFolder } from "./entities/ChatFolder";
import { ProfileOwnPost } from "./entities/ProfileOwnPost";
import { SyncChangeJournal } from "./entities/SyncChangeJournal";
import path from "path";
import fs from "node:fs";

// Resolve relative SQLite paths against the package root (packages/backend),
// not the process CWD, so `file:./dev.db` means the same thing whether the
// app is started from the monorepo root or from packages/backend.
// Compiled layout is dist/src/core/db/dataSource.js -> four levels up.
const PACKAGE_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

const getDatabasePath = (): string => {
  const dbUrl = process.env.DATABASE_URL ?? "file:./dev.db";
  const raw = dbUrl.replace(/^file:/, "");
  const dbPath = path.isAbsolute(raw) ? raw : path.resolve(PACKAGE_ROOT, raw);
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dbPath;
};

export const AppDataSource = new DataSource({
  type: "better-sqlite3",
  database: getDatabasePath(),
  entities: [
    Board,
    Post,
    Media,
    Settings,
    ChatProfile,
    ProfileThreadState,
    ChatFolder,
    ProfileOwnPost,
    SyncChangeJournal,
  ],
  migrations: [path.join(__dirname, "migrations", "*.{ts,js}")],
  synchronize: false,
  logging: process.env.NODE_ENV === "development",
  enableWAL: true,
  timeout: 5000,
  prepareDatabase: (db) => {
    db.pragma("journal_mode = WAL");
    db.pragma("synchronous = NORMAL");
    db.pragma("cache_size = -64000");
    db.pragma("temp_store = MEMORY");
    db.pragma("mmap_size = 268435456");
    db.pragma("wal_autocheckpoint = 1000");
    // Enforce the FK constraints created by migrations 0-3 (RESTRICT/CASCADE/SET NULL).
    // NOTE: better-sqlite3 happens to enable foreign_keys by default, but raw SQLite
    // does not — set it explicitly so onDelete rules never depend on driver defaults.
    db.pragma("foreign_keys = ON");
    // Busy handling for multi-process (api + sync processes) access is provided by the
    // driver-level `timeout: 5000` option above; this pragma makes it explicit.
    db.pragma("busy_timeout = 5000");
  },
});
