import type { ResponseBoard } from "../../../types/responseBoardsList";
import { DataSource } from "typeorm";
import { Board } from "../entities/Board";
import { getPrivateBoardIds } from "../../../media/boardPrivacy";

export const dbModelBoards = (dataSource: DataSource) => ({
  insert: async (board: ResponseBoard) => {
    const boardRepository = dataSource.getRepository(Board);
    const now = Date.now();
    const newBoard = boardRepository.create({
      id: board.id,
      tag: board.tag,
      name: board.name,
      isPublic: board.is_public !== false,
      updatedAt: now,
    });
    return boardRepository.save(newBoard);
  },
  update: async (board: ResponseBoard) => {
    const boardRepository = dataSource.getRepository(Board);
    const now = Date.now();
    await boardRepository.update(
      { id: board.id },
      {
        tag: board.tag,
        name: board.name,
        isPublic: board.is_public !== false,
        updatedAt: now,
      },
    );
    return boardRepository.findOne({ where: { id: board.id } });
  },
  isExist: async (board: ResponseBoard) => {
    const boardRepository = dataSource.getRepository(Board);
    const count = await boardRepository.count({
      where: { id: board.id },
    });
    return count > 0;
  },
  findById: async (id: number) => {
    return dataSource.getRepository(Board).findOne({ where: { id } });
  },
  getPrivateIds: async (ids: number[]) => getPrivateBoardIds(dataSource, ids),
  findByTag: async (tag: string) => {
    return dataSource.getRepository(Board).findOne({ where: { tag } });
  },
  deleteByTag: async (tag: string) => {
    return dataSource.getRepository(Board).delete({ tag });
  },
});
