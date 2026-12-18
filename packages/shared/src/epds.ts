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
export type EpdsResponseChatIdentify = { profileToken: string; ok: boolean };
export type EpdsResponseChatThreads = { items: EpdsChatThread[]; hiddenItems: EpdsChatThread[]; count: number; folders: EpdsChatFolder[] };
export type EpdsResponseChatThread = { item: EpdsPost };
export type EpdsResponseChatFolders = { items: EpdsChatFolder[] };

export type EpdsBoard = {
  id: number;
  tag: string;
  name: string;
  isPublic?: boolean;
  /** Сколько тредов доски содержат непрочитанные ответы (сессия чата через cookie/query). */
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

