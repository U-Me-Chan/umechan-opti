import { test } from "node:test";
import assert from "node:assert/strict";
import {
  JOURNAL_DEFAULT_LIMIT,
  JOURNAL_MAX_LIMIT,
  buildJournalLocation,
  datetimeLocalToEpochMs,
  epochMsToDatetimeLocal,
  formatJournalTime,
  hasActiveFilters,
  sanitizeJournalQuery,
  stringifyChangeValue,
} from "./journal.core.ts";

test("sanitize drops empty and whitespace-only values", () => {
  const query = sanitizeJournalQuery({
    op: "",
    table_name: "   ",
    record_key: "",
    sync_run_id: "  ",
    created_from: "",
    created_to: "",
  });
  assert.deepEqual(query, { limit: JOURNAL_DEFAULT_LIMIT, excludeUpdatedAt: true });
});

test("sanitize hides updated_at bumps by default and honours an explicit off switch", () => {
  assert.equal(sanitizeJournalQuery({}).excludeUpdatedAt, true);
  assert.equal(sanitizeJournalQuery({ exclude_updated_at: "false" }).excludeUpdatedAt, false);
  assert.equal(sanitizeJournalQuery({ exclude_updated_at: ["false", "true"] }).excludeUpdatedAt, true);
  assert.equal(sanitizeJournalQuery({ exclude_updated_at: ["false"] }).excludeUpdatedAt, false);
});

test("sanitize keeps only the exact op enum values", () => {
  assert.equal(sanitizeJournalQuery({ op: "UPDATE" }).op, "UPDATE");
  assert.equal(sanitizeJournalQuery({ op: "DELETE" }).op, "DELETE");
  // Lowercase, INSERT (never journaled) and typos are all dropped.
  assert.equal(sanitizeJournalQuery({ op: "update" }).op, undefined);
  assert.equal(sanitizeJournalQuery({ op: "INSERT" }).op, undefined);
  assert.equal(sanitizeJournalQuery({ op: "updte" }).op, undefined);
});

test("sanitize takes the first value of repeated params", () => {
  assert.equal(sanitizeJournalQuery({ op: ["DELETE", "UPDATE"] }).op, "DELETE");
});

test("sanitize clamps limit into [1, MAX] and defaults otherwise", () => {
  assert.equal(sanitizeJournalQuery({ limit: "9999" }).limit, JOURNAL_MAX_LIMIT);
  assert.equal(sanitizeJournalQuery({ limit: "20" }).limit, 20);
  assert.equal(sanitizeJournalQuery({ limit: "0" }).limit, JOURNAL_DEFAULT_LIMIT);
  assert.equal(sanitizeJournalQuery({ limit: "abc" }).limit, JOURNAL_DEFAULT_LIMIT);
  assert.equal(sanitizeJournalQuery({ limit: "-5" }).limit, JOURNAL_DEFAULT_LIMIT);
});

test("sanitize keeps offset 0 and drops invalid offsets", () => {
  assert.equal(sanitizeJournalQuery({ offset: "0" }).offset, 0);
  assert.equal(sanitizeJournalQuery({ offset: "100" }).offset, 100);
  assert.equal(sanitizeJournalQuery({ offset: "-10" }).offset, undefined);
  assert.equal(sanitizeJournalQuery({ offset: "abc" }).offset, undefined);
});

test("sanitize drops over-long string filters but keeps boundary lengths", () => {
  const long64 = "a".repeat(64);
  const long65 = "a".repeat(65);
  assert.equal(sanitizeJournalQuery({ table_name: long64 }).tableName, long64);
  assert.equal(sanitizeJournalQuery({ table_name: long65 }).tableName, undefined);
  assert.equal(sanitizeJournalQuery({ record_key: long64 }).recordKey, long64);
  assert.equal(sanitizeJournalQuery({ record_key: long65 }).recordKey, undefined);
  const long128 = "r".repeat(128);
  assert.equal(sanitizeJournalQuery({ sync_run_id: long128 }).syncRunId, long128);
  assert.equal(sanitizeJournalQuery({ sync_run_id: "r".repeat(129) }).syncRunId, undefined);
});

test("datetimeLocalToEpochMs parses the input shapes and rejects junk", () => {
  const ms = datetimeLocalToEpochMs("2026-12-20T02:00");
  assert.equal(ms, new Date("2026-12-20T02:00").getTime());
  assert.equal(datetimeLocalToEpochMs("2026-12-20T02:00:30"), new Date("2026-12-20T02:00:30").getTime());
  // V8 normalizes overflow days (Feb 30 -> Mar 2); the core must reject them.
  assert.equal(datetimeLocalToEpochMs("2026-02-30T00:00"), undefined);
  assert.equal(datetimeLocalToEpochMs("2026-04-31T00:00"), undefined);
  // Leap day stays valid in a leap year.
  assert.notEqual(datetimeLocalToEpochMs("2024-02-29T12:00"), undefined);
  assert.equal(datetimeLocalToEpochMs("2026-13-01T00:00"), undefined); // invalid month
  assert.equal(datetimeLocalToEpochMs("2026-12-20T25:00"), undefined); // invalid hour
  assert.equal(datetimeLocalToEpochMs("hello"), undefined);
  assert.equal(datetimeLocalToEpochMs("2026-12-20 02:00"), undefined); // space separator
  assert.equal(datetimeLocalToEpochMs(undefined), undefined);
});

test("datetime-local round-trips through epoch ms at minute precision", () => {
  const ms = new Date("2026-12-20T02:03:00").getTime();
  const local = epochMsToDatetimeLocal(ms);
  assert.match(local, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.equal(datetimeLocalToEpochMs(local), new Date("2026-12-20T02:03").getTime());
});

test("buildJournalLocation emits /journal with only the active filters", () => {
  assert.equal(buildJournalLocation({ limit: 50, excludeUpdatedAt: true }), "/journal");
  assert.equal(buildJournalLocation({ excludeUpdatedAt: false }), "/journal?exclude_updated_at=false");
  assert.equal(
    buildJournalLocation({ op: "UPDATE", tableName: "Post", offset: 100, limit: 50 }),
    "/journal?op=UPDATE&table_name=Post",
  );
  const withDates = buildJournalLocation({
    createdFrom: new Date("2026-12-20T02:00").getTime(),
    createdTo: new Date("2026-12-21T03:00").getTime(),
  });
  // URLSearchParams percent-encodes the colon in the datetime value.
  assert.match(withDates, /^\/journal\?created_from=\d{4}-\d{2}-\d{2}T\d{2}(?:%3A|:)\d{2}&created_to=\d{4}-\d{2}-\d{2}T\d{2}(?:%3A|:)\d{2}$/);
});

test("hasActiveFilters ignores pagination-only queries", () => {
  assert.equal(hasActiveFilters({ offset: 100, limit: 50, excludeUpdatedAt: true }), false);
  assert.equal(hasActiveFilters({ excludeUpdatedAt: false }), true);
  assert.equal(hasActiveFilters({ op: "DELETE" }), true);
  assert.equal(hasActiveFilters({ recordKey: "42" }), true);
});

test("stringifyChangeValue renders unknown values safely", () => {
  assert.equal(stringifyChangeValue("text"), "text");
  assert.equal(stringifyChangeValue(42), "42");
  assert.equal(stringifyChangeValue(true), "true");
  assert.equal(stringifyChangeValue(null), "—");
  assert.equal(stringifyChangeValue(undefined), "—");
  assert.equal(stringifyChangeValue({ nested: 1 }), '{"nested":1}');
});

test("formatJournalTime renders DD.MM.YYYY HH:MM:SS (ru-RU joins with a comma)", () => {
  const formatted = formatJournalTime(new Date("2026-12-20T02:03:04").getTime());
  assert.match(formatted, /^\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}:\d{2}$/);
});
