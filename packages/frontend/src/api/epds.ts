import { resolveEpdsBaseUrl } from "./epdsBaseUrl";
import {
  EpdsResponseBoard,
  EpdsResponseBoards,
  EpdsResponseBoardThreads,
  EpdsResponseFeed,
  EpdsResponseChatIdentify,
  EpdsResponseChatThreads,
  EpdsResponseChatThread,
  EpdsResponsePostById,
  EpdsResponseForceSync,
  EpdsResponseJournal,
  EpdsResponseThread,
  EpdsJournalQuery,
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
    headers?: Record<string, string>;
    /** ISR caching for server-side reads of sync-driven data; ignored in the browser. */
    revalidate?: boolean;
    /** Cache tags for on-demand invalidation via /api/revalidate; ignored in the browser. */
    tags?: string[];
  } = {},
): Promise<T> => {
  const { method = "GET", params, body, revalidate = false, tags, headers } = options;

  const response = await fetch(buildUrl(path, params), {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: IS_SERVER ? "omit" : "include",
    ...(revalidate && IS_SERVER
      ? { next: { revalidate: DATA_REVALIDATE_SECONDS, ...(tags?.length ? { tags } : {}) } }
      : {}),
  });

  if (!response.ok) {
    throw new Error(`EPDS API request failed: ${method} ${path} -> ${response.status}`);
  }

  return (await response.json()) as T;
};

export const epdsApi = {
  board: async (boardTag: string, unmod: UnmodFlag = "false") => {
    return epdsRequest<EpdsResponseBoard>(`/v2/board/${boardTag}`, {
      params: { unmod },
      revalidate: true,
      tags: [`board:${boardTag}`],
    });
  },
  boardsList: async (unmod: UnmodFlag = "false") => {
    return epdsRequest<EpdsResponseBoards>("/v2/boards", { params: { unmod }, revalidate: true });
  },
  threadsList: async (
    boardTag: string,
    offset = 0,
    // `|| 20` guards against an unset NEXT_PUBLIC_DEFAULT_LIMIT: Number(undefined)
    // is NaN and would build an invalid `limit=NaN` URL (SSR 500). 20 matches .env.example.
    limit = Number(process.env.NEXT_PUBLIC_DEFAULT_LIMIT) || 20,
    unmod: UnmodFlag = "false",
  ) => {
    return epdsRequest<EpdsResponseBoardThreads>(`/v2/board/${boardTag}/threads`, {
      params: { offset, limit, unmod },
      revalidate: true,
      tags: [`board:${boardTag}`],
    });
  },
  threadWithReplies: async (threadId: number, unmod: UnmodFlag = "false") => {
    return epdsRequest<EpdsResponseThread>(`/v2/thread/${threadId}`, {
      params: { unmod },
      revalidate: true,
      tags: [`thread:${threadId}`],
    });
  },
  feed: async (
    offset = 0,
    limit = Number(process.env.NEXT_PUBLIC_DEFAULT_LIMIT) || 20, // NaN guard, see threadsList
    unmod: UnmodFlag = "false",
  ) => {
    return epdsRequest<EpdsResponseFeed>("/v2/feed", {
      params: { offset, limit, unmod },
      revalidate: true,
      tags: ["feed"],
    });
  },
  getPost: async (postId: number, unmod: UnmodFlag = "false") => {
    return epdsRequest<EpdsResponsePostById>(`/v2/post/${postId}`, { params: { unmod } });
  },
  forceSync: async (threadId: number) => {
    return epdsRequest<EpdsResponseForceSync>("/v2/util/force_sync", { method: "POST", body: { thread_id: threadId } });
  },
  /**
   * Sync change journal, newest first. No ISR on purpose: the journal is
   * live operational data and the page must reflect it as of request time
   * (revalidate: false => the fetch carries no `next` cache config, so Next
   * treats the read as dynamic).
   */
  journal: async (query: EpdsJournalQuery = {}) => {
    const secret = IS_SERVER ? process.env.JOURNAL_SECRET : undefined;
    return epdsRequest<EpdsResponseJournal>("/v2/util/journal", {
      params: {
        table_name: query.tableName,
        op: query.op,
        sync_run_id: query.syncRunId,
        record_key: query.recordKey,
        created_from: query.createdFrom,
        created_to: query.createdTo,
        offset: query.offset,
        limit: query.limit,
        exclude_updated_at: query.excludeUpdatedAt === false ? "false" : "true",
      },
      headers: secret ? { "x-journal-secret": secret } : undefined,
    });
  },
  chatIdentify: async (passphrase: string) => {
    return epdsRequest<EpdsResponseChatIdentify>("/v2/chat/identify", { method: "POST", body: { passphrase } });
  },
  chatSession: async () => {
    return epdsRequest<{ ok: boolean }>("/v2/chat/session");
  },
  chatThreads: async (boardTag: string, offset = 0, limit = 1000, unmod: UnmodFlag = "false") => {
    return epdsRequest<EpdsResponseChatThreads>(`/v2/chat/board/${boardTag}/threads`, {
      params: { offset, limit, unmod },
    });
  },
  chatThread: async (threadId: number, unmod: UnmodFlag = "false") => {
    return epdsRequest<EpdsResponseChatThread>(`/v2/chat/thread/${threadId}`, {
      params: { unmod },
    });
  },
  chatMarkAllRead: async (boardTag: string, unmod: UnmodFlag = "false") => {
    return epdsRequest(`/v2/chat/board/${boardTag}/read_all`, { method: "POST", params: { unmod }, body: {} });
  },
  chatOwnPost: async (threadId: number, postId: number, unmod: UnmodFlag = "false") => {
    return epdsRequest("/v2/chat/own_post", { method: "POST", params: { unmod }, body: { threadId, postId } });
  },
};
