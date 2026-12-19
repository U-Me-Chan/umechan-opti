import {
  Between,
  LessThanOrEqual,
  MoreThanOrEqual,
  type DataSource,
  type FindOptionsWhere,
} from "typeorm";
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

const toView = (row: SyncChangeJournal): JournalEntryView => ({
  id: row.id,
  createdAt: row.createdAt,
  syncRunId: row.syncRunId,
  tableName: row.tableName,
  recordKey: row.recordKey,
  op: row.op as JournalEntryView["op"],
  changes: parseChanges(row.changes),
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
     */
    async list(
      query: JournalListQuery = {},
    ): Promise<{ items: JournalEntryView[]; count: number }> {
      const where: FindOptionsWhere<SyncChangeJournal> = {};
      if (query.tableName) where.tableName = query.tableName;
      if (query.op) where.op = query.op;
      if (query.syncRunId) where.syncRunId = query.syncRunId;
      if (query.recordKey) where.recordKey = query.recordKey;
      if (query.createdFrom !== undefined && query.createdTo !== undefined) {
        where.createdAt = Between(query.createdFrom, query.createdTo);
      } else if (query.createdFrom !== undefined) {
        where.createdAt = MoreThanOrEqual(query.createdFrom);
      } else if (query.createdTo !== undefined) {
        where.createdAt = LessThanOrEqual(query.createdTo);
      }

      const [rows, count] = await repo.findAndCount({
        where,
        order: { id: "DESC" },
        skip: query.offset ?? 0,
        take: query.limit ?? DEFAULT_JOURNAL_PAGE_LIMIT,
      });
      return { items: rows.map(toView), count };
    },
  };
};
