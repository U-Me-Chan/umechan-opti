import type { DbConnection } from "../../../core/db/connection";
import type { ResponseBoard } from "../../../types/responseBoardsList";
import { logger } from "../../../core/logger";
import { measureTime } from "../../../core/utils/measureTime";

export const processBoards = async (boards: ResponseBoard[], db: DbConnection) => {
  measureTime("db check boards", "start");
  let created = 0;
  let updated = 0;
  let checked = 0;

  for (const board of boards) {
    checked += 1;
    const existing = await db.boards.findById(board.id);
    if (existing) {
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

  const boardCheckTimeTaken = measureTime("db check boards", "end");

  logger.debug(
    `"boards" table updated, checked=${checked}, updated=${updated}, created=${created}, time=${boardCheckTimeTaken}ms`,
  );
};
