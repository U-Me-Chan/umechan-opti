import "./env";
import { createDbConnection, type DbConnection } from "../core/db/connection";
import type { ResponseBoard } from "../types/responseBoardsList";
import type { ResponsePost } from "../types/responseThreadsList";

export type TestDb = DbConnection;

/** Initializes the shared per-process test DataSource (runs real migrations). */
export const initTestDb = async (): Promise<TestDb> => createDbConnection();

export const makeBoard = (
  id: number,
  tag: string,
  name: string,
  isPublic = true,
): ResponseBoard => ({
  id,
  tag,
  name,
  is_public: isPublic,
});

export const makePost = (
  id: number,
  boardId: number,
  overrides: Partial<ResponsePost> = {},
): ResponsePost => ({
  id,
  board_id: boardId,
  poster: "anonymous",
  is_verify: false,
  message: `message-${id}`,
  truncated_message: `truncated-${id}`,
  subject: `subject-${id}`,
  timestamp: 1700000000000 + id,
  parent_id: null,
  updated_at: 1700000000000 + id,
  replies: [],
  ...overrides,
});

export const seedBoards = async (db: TestDb, boards: ResponseBoard[]): Promise<void> => {
  for (const board of boards) {
    await db.boards.insert(board);
  }
};

export const seedPosts = async (db: TestDb, posts: ResponsePost[]): Promise<void> => {
  await db.posts.upsertMany(posts);
};