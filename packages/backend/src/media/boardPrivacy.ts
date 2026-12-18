import { In, type DataSource } from "typeorm";
import { Board } from "../core/db/entities/Board";

const SQL_IN_CHUNK_SIZE = 500;

const chunkArray = <T>(items: T[], chunkSize: number): T[][] => {
  if (chunkSize <= 0) return [items];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
};

export const getPrivateBoardIds = async (
  dataSource: DataSource,
  boardIds: number[],
): Promise<Set<number>> => {
  const unique = [...new Set(boardIds.filter((id) => Number.isFinite(id)))];
  if (!unique.length) return new Set();

  const rows: Board[] = [];
  for (const chunk of chunkArray(unique, SQL_IN_CHUNK_SIZE)) {
    const found = await dataSource.getRepository(Board).find({
      where: { id: In(chunk) },
      select: { id: true, isPublic: true },
    });
    rows.push(...found);
  }

  return new Set(rows.filter((board) => !board.isPublic).map((board) => Number(board.id)));
};
