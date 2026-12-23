import type { DataSource } from "typeorm";
import { SyncChangeJournal } from "@/core/db/entities/SyncChangeJournal";
import type {
  JournalEntryView,
  JournalListQuery,
  RowChanges,
} from "@/core/db/journal/journal.types";

/** Default journal page size: the read API returns 100 rows per page. */
export const DEFAULT_JOURNAL_PAGE_LIMIT = 100;

/** `changes` is always written as JSON by the sync; parse defensively. */
const parseChanges = (raw: string): RowChanges => {
  try {
    return JSON.parse(raw) as RowChanges;
  } catch {
    return {};
  }
};

const stripUpdatedAt = (changes: RowChanges): RowChanges => {
  if (!("updatedAt" in changes)) return changes;
  const rest = { ...changes };
  delete rest.updatedAt;
  return rest;
};

const toView = (row: SyncChangeJournal, excludeUpdatedAt: boolean): JournalEntryView => ({
  id: row.id,
  createdAt: row.createdAt,
  syncRunId: row.syncRunId,
  tableName: row.tableName,
  recordKey: row.recordKey,
  op: row.op as JournalEntryView["op"],
  changes: excludeUpdatedAt ? stripUpdatedAt(parseChanges(row.changes)) : parseChanges(row.changes),
});

/**
 * Read side of the sync change journal: a paginated, filterable listing of
 * the rows the sync wrote. Write side lives in core/db/journal/ (diff +
 * insert); this repository only reads.
 */
export const dbModelJournal = (dataSource: DataSource) => {
  const repo = dataSource.getRepository(SyncChangeJournal);

  return {
    /**
     * One page of journal rows, newest first (id DESC), plus the total number
     * of rows matching the filters. All filters are optional; when omitted
     * they are not applied. `limit` defaults to DEFAULT_JOURNAL_PAGE_LIMIT.
     * `excludeUpdatedAt` defaults to true: bump-only UPDATE rows disappear.
     */
    async list(
      query: JournalListQuery = {},
    ): Promise<{ items: JournalEntryView[]; count: number }> {
      const excludeUpdatedAt = query.excludeUpdatedAt !== false;
      const qb = repo.createQueryBuilder("j").orderBy("j.id", "DESC");

      if (query.tableName) qb.andWhere("j.tableName = :tableName", { tableName: query.tableName });
      if (query.op) qb.andWhere("j.op = :op", { op: query.op });
      if (query.syncRunId) qb.andWhere("j.syncRunId = :syncRunId", { syncRunId: query.syncRunId });
      if (query.recordKey) qb.andWhere("j.recordKey = :recordKey", { recordKey: query.recordKey });
      if (query.createdFrom !== undefined) {
        qb.andWhere("j.createdAt >= :createdFrom", { createdFrom: query.createdFrom });
      }
      if (query.createdTo !== undefined) {
        qb.andWhere("j.createdAt <= :createdTo", { createdTo: query.createdTo });
      }

      if (excludeUpdatedAt) {
        // Hide UPDATE rows whose JSON changes contain only updatedAt (bumps).
        qb.andWhere(`NOT (
          j.op = 'UPDATE'
          AND json_valid(j.changes)
          AND json_type(j.changes, '$.updatedAt') IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM json_each(j.changes) WHERE json_each.key <> 'updatedAt'
          )
        )`);
      }

      const count = await qb.getCount();
      const rows = await qb
        .skip(query.offset ?? 0)
        .take(query.limit ?? DEFAULT_JOURNAL_PAGE_LIMIT)
        .getMany();
      return { items: rows.map((row) => toView(row, excludeUpdatedAt)), count };
    },
  };
};
