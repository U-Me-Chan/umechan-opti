import type { EntityManager } from "typeorm";
import { SyncChangeJournal } from "@/core/db/entities/SyncChangeJournal";
import type { JournalEntry } from "./journal.types";

/** Chunked to stay under SQLITE_MAX_VARIABLE_NUMBER on bulk inserts. */
const JOURNAL_INSERT_CHUNK_SIZE = 50;

/**
 * Build a unique id for one sync run. All journal rows produced by a single
 * updateAll/updatePartial share it, so a burst of upstream edits can be
 * reconstructed as a batch later.
 */
export const newRunId = (): string =>
  `run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * Persist journal entries for one sync run inside the caller's transaction.
 * Entries with an empty diff should be filtered out by the caller; this helper
 * only writes what it is given.
 */
export const insertJournalEntries = async (
  manager: EntityManager,
  entries: readonly JournalEntry[],
  runId: string,
): Promise<void> => {
  if (entries.length === 0) return;

  const createdAt = Date.now();
  const rows = entries.map((entry) => ({
    createdAt,
    syncRunId: runId,
    tableName: entry.tableName,
    recordKey: entry.recordKey,
    op: entry.op,
    changes: JSON.stringify(entry.changes),
  }));

  const repository = manager.getRepository(SyncChangeJournal);
  for (let i = 0; i < rows.length; i += JOURNAL_INSERT_CHUNK_SIZE) {
    await repository.insert(rows.slice(i, i + JOURNAL_INSERT_CHUNK_SIZE));
  }
};
