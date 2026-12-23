export const pissykakaHostname = process.env.PISSYKAKA_HOSTNAME || "scheoble.xyz";
export const pissykakaApi = process.env.PISSYKAKA_API || "https://scheoble.xyz/api";
/** Seconds between periodic full sync runs (only when full sync is enabled). */
export const fullSyncIntervalSeconds = Number(process.env.FULL_SYNC_INTERVAL_SECONDS) || 3600; // 1 hour
/**
 * Seconds between deep sync runs: a full sweep of every board's thread index
 * (no early-stop) that catches content drift beyond the periodic sync's horizon.
 */
export const deepSyncIntervalSeconds = Number(process.env.DEEP_SYNC_INTERVAL_SECONDS) || 3600; // 1 hour
export const fetchEntitiesFromApiBaseLimit = Number(process.env.FETCH_ENTITIES_FROM_API_BASE_LIMIT) || 20;
export const fetchEntitiesMaxParallelJobs = Number(process.env.FETCH_ENTITIES_MAX_PARALLEL_JOBS) || 10;

export const defaultLimit = Number(process.env.DEFAULT_LIMIT) || 20;
export const defaultThreadSize = Number(process.env.DEFAULT_THREAD_SIZE) || 5;

export const apiDefaultListenPort = Number(process.env.API_DEFAULT_LISTEN_PORT) || 3000;
export const apiDefaultListenHost = process.env.API_DEFAULT_LISTEN_HOST || '0.0.0.0';

/** Directory for locally stored media files (relative to backend package cwd). */
export const getMediaDataDir = (): string => process.env.MEDIA_DATA_DIR || "./media-data";
/** @deprecated use getMediaDataDir() */
export const mediaDataDir = getMediaDataDir();

/** Public base URL for API responses, e.g. http://localhost:3000/api */
export const getApiPublicBaseUrl = (): string =>
  process.env.API_PUBLIC_BASE_URL || `http://localhost:${apiDefaultListenPort}/api`;
/** @deprecated use getApiPublicBaseUrl() */
export const apiPublicBaseUrl = getApiPublicBaseUrl();

/**
 * Unix domain socket for force_sync IPC between the API process (src/api.ts)
 * and the sync process (src/sync.ts). Set SYNC_IPC_SOCKET explicitly when
 * the two processes do not share /tmp (e.g. separate Docker containers).
 */
export const syncSocketPath = process.env.SYNC_IPC_SOCKET || "/tmp/epds-sync.sock";

/**
 * Frontend revalidation webhook target, e.g. http://frontend:3040/api/revalidate.
 * Empty (the default) disables the force_sync → frontend cache-invalidation
 * webhook; the frontend's ISR TTL then remains the only refresh path.
 */
export const frontendRevalidateUrl = process.env.FRONTEND_REVALIDATE_URL || "";
/** Shared secret signed into the revalidation webhook (x-revalidate-secret header). */
export const revalidateSecret = process.env.REVALIDATE_SECRET || "";

/**
 * Shared secret for GET /api/v2/util/journal (x-journal-secret header).
 * Empty means every journal read is rejected with 401.
 * Read at call time so tests can mutate process.env.
 */
export const getJournalSecret = (): string => process.env.JOURNAL_SECRET || "";

const DEFAULT_CORS_ORIGINS = [
  "http://localhost:3040",
  "http://127.0.0.1:3040",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

/** Browser origins allowed to call the API with credentials. */
export const getCorsOrigins = (): string[] => {
  const raw = process.env.CORS_ORIGINS?.trim();
  if (!raw) return DEFAULT_CORS_ORIGINS;
  return raw.split(",").map((item) => item.trim()).filter(Boolean);
};

/** Chat cookie gets the Secure flag on HTTPS deployments. */
export const isChatCookieSecure = (): boolean =>
  process.env.COOKIE_SECURE === "1" || process.env.NODE_ENV === "production";

/** Single source of truth for SKIP_MIGRATIONS (consumed by core/db/connection.ts). */
export const skipMigrations = process.env.SKIP_MIGRATIONS === "1";

/**
 * Historical default used before CHAT_PASSPHRASE_SALT became mandatory in
 * production. Existing chat profiles were hashed with this value, so a live
 * deployment that never set the env var must keep using it.
 */
export const DEFAULT_CHAT_PASSPHRASE_SALT = "umechan-chat";

/**
 * Salt for chat passphrase hashing. Read at call time so tests can mutate
 * process.env. Production refuses an empty value: a missing salt used to
 * surface as a 500 on the first identify instead of a failed process start.
 */
export const getChatPassphraseSalt = (): string => {
  const salt = process.env.CHAT_PASSPHRASE_SALT?.trim() ?? "";
  if (salt) {
    return salt;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("CHAT_PASSPHRASE_SALT must be set when NODE_ENV=production");
  }
  return DEFAULT_CHAT_PASSPHRASE_SALT;
};

export const getMediaDownloadTimeoutMs = (): number =>
  Number(process.env.MEDIA_DOWNLOAD_TIMEOUT_MS) || 30_000;
export const getMediaDownloadRetryDelayMs = (): number =>
  Number(process.env.MEDIA_DOWNLOAD_RETRY_DELAY_MS) || 2_000;
export const getMediaDownloadMaxRetries = (): number =>
  Number(process.env.MEDIA_DOWNLOAD_MAX_RETRIES) || 5;

/** Запрещенные тэги досок (через запятую) */
export const bannedBoardTags = process.env.BANNED_BOARD_TAGS ? process.env.BANNED_BOARD_TAGS.split(',').map((t) => t.trim()).filter(Boolean) : [];

/** Игнорируемые при full sync тэги досок */
export const ignoredBoardTags = process.env.IGNORED_BOARD_TAGS ? process.env.IGNORED_BOARD_TAGS.split(',').map((t) => t.trim()).filter(Boolean) : [];
