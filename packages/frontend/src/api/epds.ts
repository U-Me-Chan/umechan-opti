import { resolveEpdsBaseUrl } from "./epdsBaseUrl";
import {
  EpdsResponseBoard,
  EpdsResponseBoards,
  EpdsResponseBoardThreads,
  EpdsResponseFeed,
  EpdsResponseChatIdentify,
  EpdsResponseChatThreads,
  EpdsResponseChatThread,
  EpdsResponseChatFolders,
  EpdsResponsePostById,
  EpdsResponseForceSync,
  EpdsResponseThread,
  UnmodFlag,
} from "@umechan/shared";

// SSR uses the internal network address when configured; the browser always
// uses the public one (NEXT_PUBLIC_* is inlined at build time).
const EPDS_BASE_URL = resolveEpdsBaseUrl({
  isServer: typeof window === "undefined",
  internalUrl: process.env.EPDS_API_INTERNAL_URL,
  publicUrl: process.env.NEXT_PUBLIC_EPDS_API,
}) ?? "";

const IS_SERVER = typeof window === "undefined";

/**
 * Server-side cache lifetime (seconds) for sync-driven read-only endpoints.
 *
 * Board/thread/feed data changes only when the backend sync loop runs, so
 * this must stay <= the backend FULL_SYNC_INTERVAL_SECONDS: a longer cache
 * would serve data staler than the source database. Same env var name on
 * both sides keeps the two in sync by construction.
 */
const DATA_REVALIDATE_SECONDS = (() => {
  const configured = Number(process.env.FULL_SYNC_INTERVAL_SECONDS);
  return Number.isFinite(configured) && configured > 0 ? configured : 120;
})();

type EpdsQueryValue = string | number | boolean | undefined;

const buildUrl = (path: string, params?: Record<string, EpdsQueryValue>): string => {
  const url = `${EPDS_BASE_URL}${path}`;
  if (!params) return url;

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value));
  }

  const queryString = query.toString();
  return queryString ? `${url}?${queryString}` : url;
};

const epdsRequest = async <T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    params?: Record<string, EpdsQueryValue>;
    body?: unknown;
    /** ISR caching for server-side reads of sync-driven data; ignored in the browser. */
    revalidate?: boolean;
  } = {},
): Promise<T> => {
  const { method = "GET", params, body, revalidate = false } = options;

  const response = await fetch(buildUrl(path, params), {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: IS_SERVER ? "omit" : "include",
    ...(revalidate && IS_SERVER ? { next: { revalidate: DATA_REVALIDATE_SECONDS } } : {}),
  });

  if (!response.ok) {
    throw new Error(`EPDS API request failed: ${method} ${path} -> ${response.status}`);
  }

  return (await response.json()) as T;
};

export const epdsApi = {
  board: async (boardTag: string, unmod: UnmodFlag = "false") => {
    return epdsRequest<EpdsResponseBoard>(`/v2/board/${boardTag}`, { params: { unmod }, revalidate: true });
  },
  boardsList: async (unmod: UnmodFlag = "false") => {
    return epdsRequest<EpdsResponseBoards>("/v2/boards", { params: { unmod }, revalidate: true });
  },
  threadsList: async (
    boardTag: string,
    offset = 0,
    limit = Number(process.env.NEXT_PUBLIC_DEFAULT_LIMIT),
    unmod: UnmodFlag = "false",
  ) => {
    return epdsRequest<EpdsResponseBoardThreads>(`/v2/board/${boardTag}/threads`, {
      params: { offset, limit, unmod },
      revalidate: true,
    });
  },
  threadWithReplies: async (threadId: number, unmod: UnmodFlag = "false") => {
    return epdsRequest<EpdsResponseThread>(`/v2/thread/${threadId}`, { params: { unmod }, revalidate: true });
  },
  feed: async (
    offset = 0,
    limit = Number(process.env.NEXT_PUBLIC_DEFAULT_LIMIT),
    unmod: UnmodFlag = "false",
  ) => {
    return epdsRequest<EpdsResponseFeed>("/v2/feed", { params: { offset, limit, unmod }, revalidate: true });
  },
  getPost: async (postId: number, unmod: UnmodFlag = "false") => {
    return epdsRequest<EpdsResponsePostById>(`/v2/post/${postId}`, { params: { unmod } });
  },
  forceSync: async (threadId: number) => {
    return epdsRequest<EpdsResponseForceSync>("/v2/util/force_sync", { method: "POST", body: { thread_id: threadId } });
  },
  chatIdentify: async (passphrase: string) => {
    return epdsRequest<EpdsResponseChatIdentify>("/v2/chat/identify", { method: "POST", body: { passphrase } });
  },
  chatSession: async () => {
    return epdsRequest<{ ok: boolean }>("/v2/chat/session");
  },
  chatThreads: async (boardTag: string, offset = 0, limit = 1000) => {
    return epdsRequest<EpdsResponseChatThreads>(`/v2/chat/board/${boardTag}/threads`, {
      params: { offset, limit },
    });
  },
  chatThread: async (threadId: number) => {
    return epdsRequest<EpdsResponseChatThread>(`/v2/chat/thread/${threadId}`);
  },
  chatMarkThreadRead: async (threadId: number, profileToken?: string) => {
    return epdsRequest(`/v2/chat/thread/${threadId}/read`, { method: "POST", body: { profileToken } });
  },
  chatMarkAllRead: async (boardTag: string, profileToken?: string) => {
    return epdsRequest(`/v2/chat/board/${boardTag}/read_all`, { method: "POST", body: { profileToken } });
  },
  chatSetHidden: async (threadId: number, profileToken: string | undefined, hidden: boolean) => {
    return epdsRequest(`/v2/chat/thread/${threadId}/hidden`, { method: "POST", body: { profileToken, hidden } });
  },
  chatSetAlias: async (threadId: number, profileToken: string | undefined, alias: string | null) => {
    return epdsRequest(`/v2/chat/thread/${threadId}/alias`, { method: "POST", body: { profileToken, alias } });
  },
  chatFolders: async (boardTag: string) => {
    return epdsRequest<EpdsResponseChatFolders>(`/v2/chat/board/${boardTag}/folders`);
  },
  chatCreateFolder: async (boardTag: string, profileToken: string | undefined, name: string) => {
    return epdsRequest(`/v2/chat/board/${boardTag}/folders`, { method: "POST", body: { profileToken, name } });
  },
  chatRenameFolder: async (folderId: number, profileToken: string | undefined, name: string) => {
    return epdsRequest(`/v2/chat/folder/${folderId}`, { method: "PUT", body: { profileToken, name } });
  },
  chatDeleteFolder: async (folderId: number, profileToken: string | undefined) => {
    return epdsRequest(`/v2/chat/folder/${folderId}`, { method: "DELETE", body: { profileToken } });
  },
  chatAssignFolder: async (threadId: number, profileToken: string | undefined, folderId: number | null) => {
    return epdsRequest(`/v2/chat/thread/${threadId}/folder`, { method: "POST", body: { profileToken, folderId } });
  },
  chatOwnPost: async (threadId: number, postId: number, profileToken?: string) => {
    return epdsRequest("/v2/chat/own_post", { method: "POST", body: { profileToken, threadId, postId } });
  },
};