/**
 * Universal sync change journal types.
 *
 * The journal is table-agnostic: every recorded change is a row describing
 * "table X / record Y / op / which columns changed from old -> new". The
 * `changes` payload is a JSON map keyed by column name, so the same journal
 * works for any table and any set of columns without schema changes.
 */

/** A single column transition. `new` is absent for DELETE (the row is gone). */
export type ColumnChange = {
  old: unknown;
  new?: unknown;
};

/** Map of column name -> transition, for one record. */
export type RowChanges = Record<string, ColumnChange>;

/**
 * Operations the journal records.
 * INSERT is intentionally not journaled: a brand-new row has no "previous
 * data" that the sync would overwrite, and its current values already live in
 * the entity table. UPDATE and DELETE are the cases where old values would
 * otherwise be lost forever.
 */
export type JournalOp = "UPDATE" | "DELETE";

export type JournalEntry = {
  /** Logical table name, e.g. "Post" | "Board" | "Media". */
  tableName: string;
  /** Primary key of the record as a string (bigint-safe). */
  recordKey: string;
  op: JournalOp;
  changes: RowChanges;
};
