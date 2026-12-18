import type { DbConnection } from "../../core/db/connection";
import { serializeMedia, serializePost } from "../../core/serialization/post";
import { IdentifyRateLimiter } from "./identifyRateLimiter";

type ChatRepository = DbConnection["chat"];
type BoardsRepository = DbConnection["boards"];

/**
 * Result of a chat operation. Failures carry the exact HTTP status and
 * message so routes can reproduce the pre-refactor response bodies
 * ({ error: string }) byte-for-byte.
 */
export type ChatResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400 | 401 | 404 | 429; error: string };

export type ChatBoardThreadsPayload = {
  items: unknown[];
  hiddenItems: unknown[];
  count: number;
  folders: Array<{ id: number; name: string; boardId: number }>;
};

/**
 * Chat domain: profile identification (rate-limited), session check,
 * per-board thread lists with unread counters / folders / previews,
 * thread read tracking, hidden/alias state and own posts.
 */
export class ChatService {
  private readonly identifyLimiter = new IdentifyRateLimiter();

  constructor(
    private readonly chat: ChatRepository,
    private readonly boards: BoardsRepository,
  ) {}

  async identify(passphrase: string, identity: string): Promise<ChatResult<{ profileToken: string }>> {
    // The attempt is recorded even when the passphrase is rejected later,
    // matching the original handler order.
    if (!this.identifyLimiter.tryConsume(identity)) {
      return { ok: false, status: 429, error: "too many identify attempts" };
    }
    const trimmed = passphrase.trim();
    if (trimmed.length < 3) {
      return { ok: false, status: 400, error: "passphrase is too short" };
    }
    const profile = await this.chat.identify(trimmed);
    return { ok: true, data: { profileToken: profile.token } };
  }

  async hasSession(profileToken: string): Promise<boolean> {
    const profile = await this.chat.profileByToken(profileToken);
    return Boolean(profile);
  }

  async listBoardThreads(
    profileToken: string,
    boardTag: string,
    offset: number,
    limit: number | undefined,
  ): Promise<ChatResult<ChatBoardThreadsPayload>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }

    const board = await this.boards.findByTag(boardTag);
    if (!board) {
      return { ok: false, status: 404, error: "board not found" };
    }

    const threads = await this.chat.listThreadsByBoard(boardTag, offset, limit);
    const count = await this.chat.countThreadsByBoard(boardTag);
    const threadIds = threads.map((item) => Number(item.id));
    const [states, folders, lastReplyPreviewByThread, firstImageMediaByThread] = await Promise.all([
      this.chat.listStatesByProfileAndThreads(profile.id, threadIds),
      this.chat.listFolders(profile.id, board.id),
      this.chat.lastReplyPreviewByThreadIds(threadIds),
      this.chat.firstPissykakaImageMediaByThreadIds(threadIds),
    ]);
    const statesMap = new Map(states.map((item) => [item.threadId, item]));

    const responseItems = await Promise.all(threads.map(async (thread) => {
      const state = statesMap.get(thread.id);
      const lastSeenPostId = Number(state?.lastSeenPostId ?? 0);
      const unreadCounter = await this.chat.unreadCountForThread(profile.id, thread.id, lastSeenPostId);
      const displayTitle = state?.alias?.trim() || thread.subject?.trim() || `Thread #${thread.id}`;
      const thumb = firstImageMediaByThread.get(thread.id);
      const lastPreview = lastReplyPreviewByThread.get(thread.id);
      const serializedThread = serializePost(thread);
      if (!serializedThread) return null;
      return {
        ...serializedThread,
        unreadCounter,
        isNewThread: state?.lastSeenPostId == null,
        isHidden: Boolean(state?.hidden),
        alias: state?.alias ?? null,
        folderId: state?.folderId ?? null,
        displayTitle,
        firstPicture: thumb ? serializeMedia(thumb) : null,
        lastReplyTruncatedText: lastPreview?.truncatedText ?? "",
        lastReplyAuthor: lastPreview?.author ?? "",
      };
    }));

    return {
      ok: true,
      data: {
        items: responseItems.filter((item): item is NonNullable<typeof item> => item != null && !item.isHidden),
        hiddenItems: responseItems.filter((item): item is NonNullable<typeof item> => item != null && item.isHidden),
        count,
        folders: folders.map((item) => ({ id: item.id, name: item.name, boardId: item.boardId })),
      },
    };
  }

  async getThread(
    profileToken: string,
    postId: number,
  ): Promise<ChatResult<ReturnType<typeof serializePost>>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    const thread = await this.chat.threadWithReplies(postId);
    if (!thread) {
      return { ok: false, status: 404, error: "thread not found" };
    }
    const lastPostId = Number(thread.replies?.length ? thread.replies[thread.replies.length - 1].id : thread.id);
    await this.chat.markThreadRead(profile.id, thread.id, lastPostId);
    return { ok: true, data: serializePost(thread) };
  }

  async markThreadRead(profileToken: string, postId: number): Promise<ChatResult<null>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    const thread = await this.chat.threadWithReplies(postId);
    if (!thread) {
      return { ok: false, status: 404, error: "thread not found" };
    }
    const lastPostId = Number(thread.replies?.length ? thread.replies[thread.replies.length - 1].id : thread.id);
    await this.chat.markThreadRead(profile.id, thread.id, lastPostId);
    return { ok: true, data: null };
  }

  async markAllRead(profileToken: string, boardTag: string): Promise<ChatResult<null>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    await this.chat.markAllReadByBoard(profile.id, boardTag);
    return { ok: true, data: null };
  }

  async setHidden(profileToken: string, postId: number, hidden: boolean): Promise<ChatResult<null>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    await this.chat.setHidden(profile.id, postId, hidden);
    return { ok: true, data: null };
  }

  async setAlias(profileToken: string, postId: number, alias: string | null): Promise<ChatResult<null>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    await this.chat.setAlias(profile.id, postId, alias);
    return { ok: true, data: null };
  }

  async listFolders(
    profileToken: string,
    boardTag: string,
  ): Promise<ChatResult<Awaited<ReturnType<ChatRepository["listFolders"]>>>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    const board = await this.boards.findByTag(boardTag);
    if (!board) {
      return { ok: false, status: 404, error: "board not found" };
    }
    const items = await this.chat.listFolders(profile.id, board.id);
    return { ok: true, data: items };
  }

  async createFolder(
    profileToken: string,
    boardTag: string,
    name: string,
  ): Promise<ChatResult<Awaited<ReturnType<ChatRepository["createFolder"]>>>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    const board = await this.boards.findByTag(boardTag);
    if (!board) {
      return { ok: false, status: 404, error: "board not found" };
    }
    const trimmed = name.trim();
    if (!trimmed) {
      return { ok: false, status: 400, error: "folder name is required" };
    }
    const item = await this.chat.createFolder(profile.id, board.id, trimmed);
    return { ok: true, data: item };
  }

  async renameFolder(
    profileToken: string,
    folderId: number,
    name: string,
  ): Promise<ChatResult<Awaited<ReturnType<ChatRepository["renameFolder"]>>>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    const trimmed = name.trim();
    if (!trimmed) {
      return { ok: false, status: 400, error: "folder name is required" };
    }
    const folder = await this.chat.renameFolder(profile.id, folderId, trimmed);
    if (!folder) {
      return { ok: false, status: 404, error: "folder not found" };
    }
    return { ok: true, data: folder };
  }

  async deleteFolder(profileToken: string, folderId: number): Promise<ChatResult<null>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    const ok = await this.chat.deleteFolder(profile.id, folderId);
    if (!ok) {
      return { ok: false, status: 404, error: "folder not found" };
    }
    return { ok: true, data: null };
  }

  async assignFolder(
    profileToken: string,
    postId: number,
    folderId: number | null,
  ): Promise<ChatResult<null>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    await this.chat.assignThreadFolder(profile.id, postId, folderId);
    return { ok: true, data: null };
  }

  async addOwnPost(profileToken: string, threadId: number, postId: number): Promise<ChatResult<null>> {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false, status: 401, error: "invalid profile token" };
    }
    if (!Number.isFinite(threadId) || threadId <= 0 || !Number.isFinite(postId) || postId <= 0) {
      return { ok: false, status: 400, error: "threadId and postId are required" };
    }
    await this.chat.addOwnPost(profile.id, threadId, postId);
    return { ok: true, data: null };
  }
}