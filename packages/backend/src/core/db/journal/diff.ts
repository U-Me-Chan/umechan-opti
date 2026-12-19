import type { RowChanges } from "@/core/db/journal/journal.types";

/**
 * Compare two loose values for equality.
 *
 * `null` and `undefined` are treated as the same "empty" value so an absent
 * optional column does not produce a phantom change. Falsy values (`0`, `""`,
 * `false`) are kept as real values. Anything else falls back to a string
 * comparison, which is enough for the primitive columns the synced entities
 * carry (numbers, strings, booleans).
 */
const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (typeof a === "number" && typeof b === "number") return a === b;
  if (typeof a === "boolean" || typeof b === "boolean") return a === b;
  return String(a) === String(b);
};

/**
 * Diff two row-shaped objects over a fixed set of columns.
 *
 * Returns `null` when nothing changed (so the caller can skip writing a journal
 * row), otherwise a map of column -> { old, new } containing only the columns
 * that actually differ. Works on any object (TypeORM entities, plain row
 * mappers) because it only reads the named columns.
 */
export const diffColumns = (
  existing: object,
  next: object,
  columns: readonly string[],
): RowChanges | null => {
  const ex = existing as Record<string, unknown>;
  const nx = next as Record<string, unknown>;
  const out: RowChanges = {};
  for (const col of columns) {
    const oldVal = ex[col] ?? null;
    const newVal = nx[col] ?? null;
    if (!same(oldVal, newVal)) out[col] = { old: oldVal, new: newVal };
  }
  return Object.keys(out).length > 0 ? out : null;
};

/**
 * Capture the previous values of every column for a row that is about to be
 * removed (DELETE case). Unlike diffColumns there is no "new" side; the row is
 * gone, so only `old` is recorded.
 */
export const snapshotColumns = (row: object, columns: readonly string[]): RowChanges => {
  const r = row as Record<string, unknown>;
  const out: RowChanges = {};
  for (const col of columns) out[col] = { old: r[col] ?? null };
  return out;
};
