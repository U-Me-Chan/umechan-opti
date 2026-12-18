import type { DbConnection } from "../../core/db/connection";
import { serializePost, serializePosts } from "../../core/serialization/post";

type ApiQueries = DbConnection["apis"];
type ChatRepository = DbConnection["chat"];

export type BoardsListQuery = { unmod: boolean; profileToken: string };
export type BoardQuery = { unmod: boolean; boardTag: string };
export type BoardThreadsQuery = BoardQuery & {
  offset?: number;
  limit?: number;
  threadSize?: number;
};
export type PostByIdQuery = { unmod: boolean; postId: number };
export type FeedQuery = {
  unmod: boolean;
  offset?: number;
  limit?: number;
  threadSize?: number;
};

/**
 * Public read side: boards list, board lookup, board threads, single
 * thread/post and the global feed. Wire formats come from the shared
 * serializers so responses stay byte-identical to the pre-refactor API.
 */
export class BoardsService {
  constructor(
    private readonly apis: ApiQueries,
    private readonly chat: ChatRepository,
  ) {}

  async listBoards(query: BoardsListQuery) {
    const boards = await this.apis.boards.getAll(query.unmod);
    const profile = await this.chat.profileByToken(query.profileToken);
    const boardNumericIds = boards.map((b) => Number(b.id));
    let unreadThreadsByBoardId = new Map<number, number>();
    if (profile && boardNumericIds.length > 0) {
      unreadThreadsByBoardId = await this.chat.countThreadsWithUnreadByBoardIds(
        profile.id,
        boardNumericIds,
      );
    }
    return {
      items: boards.map((b) => ({
        ...b,
        chatUnreadThreadsCount: unreadThreadsByBoardId.get(Number(b.id)) ?? 0,
      })),
    };
  }

  async getBoard(query: BoardQuery) {
    const board = await this.apis.boards.getByTag(query.unmod, query.boardTag);
    return { item: board };
  }

  async getBoardThreads(query: BoardThreadsQuery) {
    const threads = await this.apis.threads.getByBoardTag(
      query.unmod,
      query.boardTag,
      query.offset,
      query.limit,
      query.threadSize,
    );
    const threadsCount = await this.apis.threads.getCountByBoardTag(query.unmod, query.boardTag);
    return { items: serializePosts(threads), count: threadsCount };
  }

  async getThread(query: PostByIdQuery) {
    const data = await this.apis.threads.getById(query.unmod, query.postId);
    return { item: serializePost(data) };
  }

  async getPost(query: PostByIdQuery) {
    const data = await this.apis.posts.getById(query.unmod, query.postId);
    return { item: serializePost(data) };
  }

  async getFeed(query: FeedQuery) {
    const data = await this.apis.feed.getAll(
      query.unmod,
      query.offset,
      query.limit,
      query.threadSize,
    );
    const threadsCount = await this.apis.feed.getCount(query.unmod);
    return { items: serializePosts(data), count: threadsCount };
  }
}