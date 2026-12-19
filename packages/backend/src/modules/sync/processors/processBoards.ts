import type { DbConnection } from "@/core/db/db.types";
import type { ResponseBoard } from "@/sources/contracts";
import { logger } from "@/core/logger";
import { measureTime } from "@/core/utils/measureTime";
import { diffColumns } from "@/core/db/journal/diff";
import { insertJournalEntries, newRunId } from "@/core/db/journal/journal";
import type { JournalEntry } from "@/core/db/journal/journal.types";

/** The Board columns the sync writes; also the exact set the journal diffs. */
const BOARD_JOURNALED_COLUMNS = ["tag", "name", "isPublic"];

const boardRowFromResponse = (board: ResponseBoard) => ({
  tag: board.tag,
  name: board.name,
  isPublic: board.is_public !== false,
});

export const processBoards = async (
  boards: ResponseBoard[],
  db: DbConnection,
  runId?: string,
) => {
  measureTime("db check boards", "start");
  let created = 0;
  let updated = 0;
  let checked = 0;

  const effectiveRunId = runId ?? newRunId();
  const journalEntries: JournalEntry[] = [];

  for (const board of boards) {
    checked += 1;
    const existing = await db.boards.findById(board.id);
    if (existing) {
      // Capture the previous board values before the update overwrites them.
      const changes = diffColumns(
        existing,
        boardRowFromResponse(board),
        BOARD_JOURNALED_COLUMNS,
      );
      if (changes) {
        journalEntries.push({
          tableName: "Board",
          recordKey: String(board.id),
          op: "UPDATE",
          changes,
        });
      }
      await db.boards.update(board);
      updated += 1;
      if (existing.isPublic && board.is_public === false) {
        await db.media.stripLocalFilesForBoard(board.id);
      }
    } else {
      await db.boards.insert(board);
      created += 1;
    }
  }

  // Board writes are few and rare; they are committed individually above, so
  // the journal is flushed as one batch afterwards. (Post/media journaling is
  // fully transactional inside syncPostsAndMedia.)
  if (journalEntries.length) {
    await insertJournalEntries(db.dataSource.manager, journalEntries, effectiveRunId);
  }

  const boardCheckTimeTaken = measureTime("db check boards", "end");

  logger.debug(
    `"boards" table updated, checked=${checked}, updated=${updated}, created=${created}, time=${boardCheckTimeTaken}ms`,
  );
};
