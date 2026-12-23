import { serializeMedia, serializePost } from "@/core/serialization/post";
import { IdentifyRateLimiter } from "./identifyRateLimiter";
import type {
  BoardsRepository,
  ChatBoardThreadsPayload,
  ChatRepository,
  ChatResult,
  PostsRepository,
} from "./chat.types";

const FOLDER_NAME_MAX = 64;
const ALIAS_MAX = 128;

const boardVisible = (board: { isPublic: boolean } | null | undefined, unmod: boolean): boolean =>
  Boolean(board) && (unmod || Boolean(board?.isPublic));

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
    private readonly posts: PostsRepository,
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

  private async requireProfile(profileToken: string) {
    const profile = await this.chat.profileByToken(profileToken);
    if (!profile) {
      return { ok: false as const, status: 401 as const, error: "invalid profile token" };
    }
    return { ok: true as const, profile };
  }

  private async requireBoard(boardTag: string, unmod: boolean) {
    const board = await this.boards.findByTag(boardTag);
    if (!boardVisible(board, unmod)) {
      return { ok: false as const, status: 404 as const, error: "board not found" };
    }
    return { ok: true as const, board: board! };
  }

  private async requireVisibleThread(postId: number, unmod: boolean) {
    const thread = await this.chat.threadWithReplies(postId);
    if (!thread) {
      return { ok: false as const, status: 404 as const, error: "thread not found" };
    }
    const board = thread.board
      ?? (thread.boardId != null ? await this.boards.findById(Number(thread.boardId)) : null);
    if (!boardVisible(board, unmod)) {
      return { ok: false as const, status: 404 as const, error: "thread not found" };
    }
    return { ok: true as const, thread, board: board! };
  }

  async listBoardThreads(
    profileToken: string,
    boardTag: string,
    offset: number,
    limit: number | undefined,
    unmod: boolean,
  ): Promise<ChatResult<ChatBoardThreadsPayload>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    const boardResult = await this.requireBoard(boardTag, unmod);
    if (!boardResult.ok) return boardResult;
    const { profile } = auth;
    const { board } = boardResult;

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
    unmod: boolean,
  ): Promise<ChatResult<ReturnType<typeof serializePost>>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    const visible = await this.requireVisibleThread(postId, unmod);
    if (!visible.ok) return visible;
    const { profile } = auth;
    const { thread } = visible;
    const lastPostId = Number(thread.replies?.length ? thread.replies[thread.replies.length - 1].id : thread.id);
    await this.chat.markThreadRead(profile.id, thread.id, lastPostId);
    return { ok: true, data: serializePost(thread) };
  }

  async markThreadRead(profileToken: string, postId: number, unmod: boolean): Promise<ChatResult<null>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    const visible = await this.requireVisibleThread(postId, unmod);
    if (!visible.ok) return visible;
    const lastPostId = Number(
      visible.thread.replies?.length
        ? visible.thread.replies[visible.thread.replies.length - 1].id
        : visible.thread.id,
    );
    await this.chat.markThreadRead(auth.profile.id, visible.thread.id, lastPostId);
    return { ok: true, data: null };
  }

  async markAllRead(profileToken: string, boardTag: string, unmod: boolean): Promise<ChatResult<null>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    const boardResult = await this.requireBoard(boardTag, unmod);
    if (!boardResult.ok) return boardResult;
    await this.chat.markAllReadByBoard(auth.profile.id, boardTag);
    return { ok: true, data: null };
  }

  async setHidden(profileToken: string, postId: number, hidden: boolean, unmod: boolean): Promise<ChatResult<null>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    const visible = await this.requireVisibleThread(postId, unmod);
    if (!visible.ok) return visible;
    await this.chat.setHidden(auth.profile.id, postId, hidden);
    return { ok: true, data: null };
  }

  async setAlias(
    profileToken: string,
    postId: number,
    alias: string | null,
    unmod: boolean,
  ): Promise<ChatResult<null>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    if (alias != null && alias.length > ALIAS_MAX) {
      return { ok: false, status: 400, error: "alias is too long" };
    }
    const visible = await this.requireVisibleThread(postId, unmod);
    if (!visible.ok) return visible;
    await this.chat.setAlias(auth.profile.id, postId, alias);
    return { ok: true, data: null };
  }

  async listFolders(
    profileToken: string,
    boardTag: string,
    unmod: boolean,
  ): Promise<ChatResult<Awaited<ReturnType<ChatRepository["listFolders"]>>>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    const boardResult = await this.requireBoard(boardTag, unmod);
    if (!boardResult.ok) return boardResult;
    const items = await this.chat.listFolders(auth.profile.id, boardResult.board.id);
    return { ok: true, data: items };
  }

  async createFolder(
    profileToken: string,
    boardTag: string,
    name: string,
    unmod: boolean,
  ): Promise<ChatResult<Awaited<ReturnType<ChatRepository["createFolder"]>>>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    const boardResult = await this.requireBoard(boardTag, unmod);
    if (!boardResult.ok) return boardResult;
    const trimmed = name.trim();
    if (!trimmed) {
      return { ok: false, status: 400, error: "folder name is required" };
    }
    if (trimmed.length > FOLDER_NAME_MAX) {
      return { ok: false, status: 400, error: "folder name is too long" };
    }
    const item = await this.chat.createFolder(auth.profile.id, boardResult.board.id, trimmed);
    return { ok: true, data: item };
  }

  async renameFolder(
    profileToken: string,
    folderId: number,
    name: string,
  ): Promise<ChatResult<Awaited<ReturnType<ChatRepository["renameFolder"]>>>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    const trimmed = name.trim();
    if (!trimmed) {
      return { ok: false, status: 400, error: "folder name is required" };
    }
    if (trimmed.length > FOLDER_NAME_MAX) {
      return { ok: false, status: 400, error: "folder name is too long" };
    }
    const folder = await this.chat.renameFolder(auth.profile.id, folderId, trimmed);
    if (!folder) {
      return { ok: false, status: 404, error: "folder not found" };
    }
    return { ok: true, data: folder };
  }

  async deleteFolder(profileToken: string, folderId: number): Promise<ChatResult<null>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    const ok = await this.chat.deleteFolder(auth.profile.id, folderId);
    if (!ok) {
      return { ok: false, status: 404, error: "folder not found" };
    }
    return { ok: true, data: null };
  }

  async assignFolder(
    profileToken: string,
    postId: number,
    folderId: number | null,
    unmod: boolean,
  ): Promise<ChatResult<null>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    const visible = await this.requireVisibleThread(postId, unmod);
    if (!visible.ok) return visible;
    if (folderId != null) {
      if (!Number.isInteger(folderId) || folderId <= 0) {
        return { ok: false, status: 400, error: "invalid folder id" };
      }
      const folder = await this.chat.findFolder(auth.profile.id, folderId);
      if (!folder || Number(folder.boardId) !== Number(visible.board.id)) {
        return { ok: false, status: 404, error: "folder not found" };
      }
    }
    await this.chat.assignThreadFolder(auth.profile.id, postId, folderId);
    return { ok: true, data: null };
  }

  async addOwnPost(
    profileToken: string,
    threadId: number,
    postId: number,
    unmod: boolean,
  ): Promise<ChatResult<null>> {
    const auth = await this.requireProfile(profileToken);
    if (!auth.ok) return auth;
    if (!Number.isInteger(threadId) || threadId <= 0 || !Number.isInteger(postId) || postId <= 0) {
      return { ok: false, status: 400, error: "threadId and postId are required" };
    }

    const thread = await this.posts.getById(threadId);
    if (thread) {
      const board = thread.boardId != null ? await this.boards.findById(Number(thread.boardId)) : null;
      if (!boardVisible(board, unmod)) {
        return { ok: false, status: 404, error: "thread not found" };
      }
    }

    const post = await this.posts.getById(postId);
    if (post) {
      const belongs = Number(post.id) === threadId || Number(post.parentId) === threadId;
      if (!belongs) {
        return { ok: false, status: 400, error: "post does not belong to thread" };
      }
      const board = post.boardId != null ? await this.boards.findById(Number(post.boardId)) : null;
      if (!boardVisible(board, unmod)) {
        return { ok: false, status: 404, error: "thread not found" };
      }
    }

    await this.chat.addOwnPost(auth.profile.id, threadId, postId);
    return { ok: true, data: null };
  }
}
