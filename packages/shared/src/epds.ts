// The backend answers 200 with { item: null } when the board/thread does not
// exist (moderated filters also hide private boards), so item is nullable.
export type EpdsResponseBoard = { item: EpdsBoard | null };
export type EpdsResponseBoards = { items: EpdsBoard[] };
export type EpdsResponseBoardThreads = { items: EpdsPost[]; count: number };
export type EpdsResponseThread = { item: EpdsPost | null };
export type EpdsResponseFeed = { items: EpdsPost[]; count: number };
// /v2/post/:id answers 200 { item: null } for unknown (or moderation-hidden)
// posts, so item is nullable — same as board/thread responses.
export type EpdsResponsePostById = { item: EpdsPost | null };
// /v2/util/force_sync answers { ok: true } or { ok: false, error } (503/500).
export type EpdsResponseForceSync = { ok: boolean; error?: string };
export type EpdsResponseChatIdentify = { ok: boolean };
export type EpdsResponseChatThreads = { items: EpdsChatThread[]; hiddenItems: EpdsChatThread[]; count: number; folders: EpdsChatFolder[] };
export type EpdsResponseChatThread = { item: EpdsPost };
export type EpdsResponseChatFolders = { items: EpdsChatFolder[] };

export type EpdsBoard = {
  id: number;
  tag: string;
  name: string;
  isPublic?: boolean;
  /** Сколько тредов доски содержат непрочитанные ответы (сессия чата через cookie). */
  chatUnreadThreadsCount?: number;
};

export type EpdsPost = {
  id: number;
  poster: string;
  posterVerified: boolean;
  subject: string;
  message: string;
  messageTruncated: string;
  timestamp: number;
  updatedAt: number;
  boardId: number;
  parentId: number | null;
  replies?: EpdsPost[];
  media?: EpdsPostMedia[];
  board: EpdsBoard;
  _count?: EpdsPostCount;
  isSticky?: boolean;
  isBlocked?: boolean;
};

export type EpdsChatThread = EpdsPost & {
  unreadCounter: number;
  isNewThread: boolean;
  isHidden: boolean;
  alias: string | null;
  folderId: number | null;
  displayTitle: string;
  /** Первая картинка pisscord в треде (OP или ответы), по порядку постов */
  firstPicture: EpdsPostMedia | null;
  /** Обрезанный текст последнего сообщения в треде (OP или последний ответ) */
  lastReplyTruncatedText: string;
  /** Автор (poster) последнего сообщения в треде */
  lastReplyAuthor: string;
};

export type EpdsChatFolder = {
  id: number;
  name: string;
  boardId: number;
};

export type EpdsPostMedia = {
  id: number;
  urlOrigin: string;
  urlPreview: string;
  mediaType: EpdsPostMediaType;
  postId: number;
};

export enum EpdsPostMediaType {
  PISSYKAKA_IMAGE = "image",
  YOUTUBE = "youtube",
  VIDEO = "video",
}

type EpdsPostCount = {
  media: number;
  replies: number;
};

/** One column transition of a journal entry; `new` is absent for DELETE. */
export type EpdsJournalColumnChange = {
  old: unknown;
  new?: unknown;
};

/**
 * One sync change journal row, as returned by GET /v2/util/journal. The
 * journal is table-agnostic: `changes` maps a column name to its old -> new
 * transition, so any table can be recorded without wire-format changes.
 */
export type EpdsJournalEntry = {
  id: number;
  /** Creation time, epoch milliseconds. */
  createdAt: number;
  syncRunId: string;
  tableName: string;
  /** Primary key of the changed record, as a string (bigint-safe). */
  recordKey: string;
  op: "UPDATE" | "DELETE";
  changes: Record<string, EpdsJournalColumnChange>;
};

export type EpdsResponseJournal = { items: EpdsJournalEntry[]; count: number };

/** Filters + pagination for the journal read API; every field is optional. */
export type EpdsJournalQuery = {
  tableName?: string;
  op?: "UPDATE" | "DELETE";
  syncRunId?: string;
  recordKey?: string;
  /** Inclusive lower bound on `createdAt`, epoch ms. */
  createdFrom?: number;
  /** Inclusive upper bound on `createdAt`, epoch ms. */
  createdTo?: number;
  offset?: number;
  limit?: number;
  /**
   * Hide bump-only `updatedAt` changes. Omitted/true excludes them; false
   * shows bumps and the `updatedAt` field again.
   */
  excludeUpdatedAt?: boolean;
};

