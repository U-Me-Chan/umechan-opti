import type { EpdsJournalQuery } from "@umechan/shared";

/**
 * Pure helpers for the /journal page: searchParam sanitization, Paginator
 * location building and change rendering. Kept free of `next` imports so the
 * logic stays testable with plain `node --test` (type stripping).
 */

/** Page size used when the URL carries no usable `limit`. */
export const JOURNAL_DEFAULT_LIMIT = 50;

/** Mirrors the backend MAX_PAGE_LIMIT; larger values are clamped, not rejected. */
export const JOURNAL_MAX_LIMIT = 500;

type RawSearchParams = Record<string, string | string[] | undefined>;

/**
 * Next hands array values for repeated params; the first one wins. Empty or
 * whitespace-only values are treated as "filter not set" (the backend rejects
 * empty strings via minLength: 1, so they must never reach the API).
 */
const firstValue = (value: string | string[] | undefined): string | undefined => {
  if (value === undefined) return undefined;
  const trimmed = (Array.isArray(value) ? value[0] : value).trim();
  return trimmed === "" ? undefined : trimmed;
};

/** Digits-only, clamped to `max`; anything else (negatives, floats, NaN) drops. */
const boundedInt = (value: string | undefined, max: number): number | undefined => {
  if (value === undefined || !/^[0-9]+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(parsed, max) : undefined;
};

const pad2 = (value: number): string => String(value).padStart(2, "0");

/**
 * `<input type="datetime-local">` value ("YYYY-MM-DDTHH:mm" or with seconds)
 * to epoch milliseconds. The bare date-time form is parsed as local time per
 * spec, matching how the input round-trips in the browser. The regex rejects
 * impossible months/hours/minutes up front, and the parsed components are
 * checked against the input because Date normalizes overflow days silently
 * ("2026-02-30" would otherwise become Mar 2 instead of being rejected).
 */
export function datetimeLocalToEpochMs(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.exec(value);
  if (!match) return undefined;

  const ms = new Date(value).getTime();
  if (!Number.isFinite(ms)) return undefined;

  const date = new Date(ms);
  const [, year, month, day] = match;
  if (
    date.getFullYear() !== Number(year) ||
    date.getMonth() !== Number(month) - 1 ||
    date.getDate() !== Number(day)
  ) {
    return undefined; // overflow day was normalized away (e.g. Feb 30 -> Mar 2)
  }

  return ms;
}

/** Epoch ms back to the minute-precision datetime-local value (local time). */
export function epochMsToDatetimeLocal(ms: number): string {
  const date = new Date(ms);
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  );
}

/**
 * Sanitizes raw searchParams into a journal query: unknown/invalid values are
 * dropped (the page must never 500 on a hand-typed URL), `limit` is clamped
 * to [1, JOURNAL_MAX_LIMIT] and defaults to JOURNAL_DEFAULT_LIMIT.
 */
export function sanitizeJournalQuery(raw: RawSearchParams): EpdsJournalQuery {
  const query: EpdsJournalQuery = {};

  const op = firstValue(raw.op);
  if (op === "UPDATE" || op === "DELETE") query.op = op;

  const tableName = firstValue(raw.table_name);
  if (tableName !== undefined && tableName.length <= 64) query.tableName = tableName;

  const recordKey = firstValue(raw.record_key);
  if (recordKey !== undefined && recordKey.length <= 64) query.recordKey = recordKey;

  const syncRunId = firstValue(raw.sync_run_id);
  if (syncRunId !== undefined && syncRunId.length <= 128) query.syncRunId = syncRunId;

  const createdFrom = datetimeLocalToEpochMs(firstValue(raw.created_from));
  if (createdFrom !== undefined) query.createdFrom = createdFrom;

  const createdTo = datetimeLocalToEpochMs(firstValue(raw.created_to));
  if (createdTo !== undefined) query.createdTo = createdTo;

  const offset = boundedInt(firstValue(raw.offset), Number.MAX_SAFE_INTEGER);
  if (offset !== undefined) query.offset = offset;

  const limit = boundedInt(firstValue(raw.limit), JOURNAL_MAX_LIMIT);
  query.limit = limit !== undefined && limit > 0 ? limit : JOURNAL_DEFAULT_LIMIT;

  // Default ON: hide bump-only updatedAt rows. The GET form submits a hidden
  // "false" plus a checkbox "true"; the last value wins.
  const excludeRaw = raw.exclude_updated_at;
  const excludeLast = Array.isArray(excludeRaw) ? excludeRaw[excludeRaw.length - 1] : excludeRaw;
  query.excludeUpdatedAt = excludeLast !== "false" && excludeLast !== "0";

  return query;
}

/** True when at least one filter (not pagination) is set. */
export function hasActiveFilters(query: EpdsJournalQuery): boolean {
  return (
    query.op !== undefined ||
    query.tableName !== undefined ||
    query.recordKey !== undefined ||
    query.syncRunId !== undefined ||
    query.createdFrom !== undefined ||
    query.createdTo !== undefined ||
    query.excludeUpdatedAt === false
  );
}

/**
 * Clean `/journal?...` href carrying the active filters for the Paginator.
 * `limit`/`offset` are intentionally omitted: the Paginator manages them and
 * strips them from the location query on its own.
 */
export function buildJournalLocation(query: EpdsJournalQuery): string {
  const params = new URLSearchParams();
  if (query.op) params.set("op", query.op);
  if (query.tableName) params.set("table_name", query.tableName);
  if (query.recordKey) params.set("record_key", query.recordKey);
  if (query.syncRunId) params.set("sync_run_id", query.syncRunId);
  if (query.createdFrom !== undefined) {
    params.set("created_from", epochMsToDatetimeLocal(query.createdFrom));
  }
  if (query.createdTo !== undefined) {
    params.set("created_to", epochMsToDatetimeLocal(query.createdTo));
  }
  if (query.excludeUpdatedAt === false) params.set("exclude_updated_at", "false");
  const search = params.toString();
  return search ? `/journal?${search}` : "/journal";
}

/**
 * Journal column values are `unknown` (the sync records any column of any
 * table): strings and numbers render as-is, null/undefined as an em dash,
 * structural values fall back to JSON.
 */
export function stringifyChangeValue(value: unknown): string {
  if (value === undefined || value === null) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

const journalTimeFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Epoch ms to "DD.MM.YYYY HH:MM:SS" (server locale, like the rest of the app). */
export function formatJournalTime(epochMs: number): string {
  return journalTimeFormatter.format(new Date(epochMs));
}
