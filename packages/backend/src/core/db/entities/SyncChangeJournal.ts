import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

/**
 * Append-only journal of every change the upstream sync makes to synced data.
 *
 * The sync performs blind upserts (`.orUpdate`) and never reads the previous
 * row, so without this journal the old values of an overwritten column (a post
 * moved between boards, an edited message, a removed media row) would be lost
 * forever. Each row records one record's change as a JSON column-diff, which
 * keeps the journal table- and column-agnostic: any table, any column, no
 * schema change required when a new column is added.
 *
 * The table is created/maintained by migration 1700000000010; `synchronize`
 * is off, so the entity here only provides TypeORM metadata for inserts.
 */
@Entity("SyncChangeJournal")
export class SyncChangeJournal {
  @PrimaryGeneratedColumn()
  id!: number;

  /** Wall-clock time the journal row was written (Date.now()). */
  @Column({ type: "integer" })
  createdAt!: number;

  /** Groups every row produced by a single sync run. */
  @Column({ type: "text" })
  syncRunId!: string;

  /** Logical table name, e.g. "Post" | "Board" | "Media". */
  @Column({ type: "text" })
  tableName!: string;

  /** Primary key of the changed record, as a string (bigint-safe). */
  @Column({ type: "text" })
  recordKey!: string;

  /** "UPDATE" (old -> new per column) or "DELETE" (old values only). */
  @Column({ type: "text" })
  op!: string;

  /** JSON: { "<column>": { "old": ..., "new": ... } }. */
  @Column({ type: "text" })
  changes!: string;
}
