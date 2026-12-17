import { DataSource } from "typeorm";
import { Board } from "./entities/Board";
import { Post } from "./entities/Post";
import { Media } from "./entities/Media";
import { Settings } from "./entities/Settings";
import { ChatProfile } from "./entities/ChatProfile";
import { ProfileThreadState } from "./entities/ProfileThreadState";
import { ChatFolder } from "./entities/ChatFolder";
import { ProfileOwnPost } from "./entities/ProfileOwnPost";
import path from "path";

const getDatabasePath = (): string => {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    return "./data/dev.db";
  }
  return dbUrl.replace(/^file:/, "");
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
    // Busy handling for multi-process (cluster) access is provided by the
    // driver-level `timeout: 5000` option above; this pragma makes it explicit.
    db.pragma("busy_timeout = 5000");
  },
});
