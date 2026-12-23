"use client";

import { FC, PropsWithChildren, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EpdsBoard, EpdsChatFolder, EpdsChatThread, EpdsPost, UnmodFlag } from "@umechan/shared";
import { epdsApi } from "@/api/epds";
import { parsePissykakaCreatedPostId, pissykakaApi } from "@/api/pissykaka";
import { isScrollable } from "../components/InfiniteScroll/InfiniteScroll";
import {
  type BoardRosterCache,
  buildCacheFromResponse,
  emptyBoardRosterCache,
  rosterSnapshotEqual,
  ROSTER_FILL_LIMIT,
  ROSTER_INITIAL_LIMIT,
  ROSTER_SCROLL_LIMIT,
} from "../rosterPagination";
import { groupThreadsByFolder, toChatMessages } from "@/utils/chatViewModel";
import { ChatAppContext, type ChatAppContextValue } from "./ChatAppContext";

type Props = PropsWithChildren & {
  unmod: UnmodFlag;
};

const BOARDS_UNREAD_POLL_MS = 5000;
/** Hidden tabs poll much less often: the UI is not visible, we only need the unread sound. */
const HIDDEN_BOARDS_UNREAD_POLL_MS = 30000;
const UNREAD_SOUND_PATH = "/sounds/chat-unread.mp3";

const playUnreadSound = () => {
  if (typeof window === "undefined") return;
  new Audio(UNREAD_SOUND_PATH).play().catch(() => void 0);
};

const isOverlayOpen = () =>
  typeof document !== "undefined" && Boolean(document.querySelector("[data-overlay-modal]"));

const threadsListEqual = (a: EpdsChatThread[], b: EpdsChatThread[]) => {
  const empty: BoardRosterCache = { ...emptyBoardRosterCache(), threads: a, hiddenThreads: [] };
  const full: BoardRosterCache = { ...emptyBoardRosterCache(), threads: b, hiddenThreads: [] };
  return rosterSnapshotEqual(empty, full);
};

export const ChatAppProvider: FC<Props> = ({ unmod, children }) => {
  const [passphrase, setPassphrase] = useState("");
  const [profileToken, setProfileToken] = useState<string | null>(null);
  const [boards, setBoards] = useState<EpdsBoard[]>([]);
  const [boardTag, setBoardTag] = useState<string>("rnd");
  const [threads, setThreads] = useState<EpdsChatThread[]>([]);
  const [folders, setFolders] = useState<EpdsChatFolder[]>([]);
  const [hasMoreRoster, setHasMoreRoster] = useState(false);
  const [selectedThreadId, setSelectedThreadId] = useState<number | null>(null);
  const [selectedThread, setSelectedThread] = useState<EpdsPost | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isMarkingAllRead, setIsMarkingAllRead] = useState(false);

  const boardCacheRef = useRef<Record<string, BoardRosterCache>>({});
  const activeBoardTagRef = useRef(boardTag);
  const rosterScrollRef = useRef<HTMLElement | null>(null);
  const profileTokenRef = useRef(profileToken);
  const selectedThreadIdRef = useRef(selectedThreadId);
  const selectBoardInFlightRef = useRef<string | null>(null);
  const prevUnreadThreadsByBoardTagRef = useRef<Record<string, number>>({});
  const prevTotalUnreadRef = useRef<number | null>(null);
  const rosterClosedRef = useRef(false);
  const rosterPageFetchRef = useRef(false);

  useEffect(() => {
    activeBoardTagRef.current = boardTag;
  }, [boardTag]);

  useEffect(() => {
    profileTokenRef.current = profileToken;
  }, [profileToken]);

  useEffect(() => {
    selectedThreadIdRef.current = selectedThreadId;
  }, [selectedThreadId]);

  const groupedThreads = useMemo(() => groupThreadsByFolder(threads, folders), [threads, folders]);

  const applySnapshotToState = useCallback((tag: string, snapshot: BoardRosterCache) => {
    boardCacheRef.current[tag] = snapshot;
    if (activeBoardTagRef.current !== tag) return;

    setThreads((prev) => (threadsListEqual(prev, snapshot.threads) ? prev : snapshot.threads));
    setFolders((prev) => {
      if (prev.length === snapshot.folders.length
        && prev.every((f, i) => f.id === snapshot.folders[i]?.id && f.name === snapshot.folders[i]?.name)) {
        return prev;
      }
      return snapshot.folders;
    });
    setHasMoreRoster(snapshot.hasMore);
  }, []);

  const fetchRosterPage = useCallback(async (
    tag: string,
    offset: number,
    limit: number,
    append: boolean,
  ): Promise<BoardRosterCache> => {
    if (rosterPageFetchRef.current) {
      throw new Error("roster fetch in flight");
    }
    rosterPageFetchRef.current = true;
    try {
      const response = await epdsApi.chatThreads(tag, offset, limit, unmod);
      const prev = append ? boardCacheRef.current[tag] : undefined;
      return buildCacheFromResponse(prev, response, offset, limit, append);
    } finally {
      rosterPageFetchRef.current = false;
    }
  }, [unmod]);

  const syncBoardInBackground = useCallback(async (tag: string) => {
    if (!profileTokenRef.current) return;
    const cached = boardCacheRef.current[tag];
    if (!cached || cached.nextOffset === 0) return;

    try {
      const response = await epdsApi.chatThreads(tag, 0, cached.nextOffset, unmod);
      const fresh = buildCacheFromResponse(undefined, response, 0, cached.nextOffset, false);
      if (rosterSnapshotEqual(cached, fresh)) return;
      applySnapshotToState(tag, fresh);
    } catch {
      // keep cached data on background sync failure
    }
  }, [applySnapshotToState, unmod]);

  const syncCurrentBoardRoster = useCallback(async () => {
    const tag = activeBoardTagRef.current;
    if (tag) await syncBoardInBackground(tag);
  }, [syncBoardInBackground]);

  const pickInitialThreadId = useCallback((snapshot: BoardRosterCache, currentId: number | null) => {
    if (rosterClosedRef.current) {
      return null;
    }
    if (currentId != null && snapshot.threads.some((t) => t.id === currentId)) {
      return currentId;
    }
    return snapshot.threads[0]?.id ?? null;
  }, []);

  const selectBoard = useCallback(async (tag: string) => {
    if (selectBoardInFlightRef.current === tag) return;

    activeBoardTagRef.current = tag;
    setBoardTag(tag);

    const cached = boardCacheRef.current[tag];
    if (cached && cached.nextOffset > 0) {
      applySnapshotToState(tag, cached);
      setSelectedThreadId((prev) => pickInitialThreadId(cached, prev));
      void syncBoardInBackground(tag);
      return;
    }

    if (!profileTokenRef.current) return;

    selectBoardInFlightRef.current = tag;
    setIsLoading(true);
    try {
      const snapshot = await fetchRosterPage(tag, 0, ROSTER_INITIAL_LIMIT, false);
      applySnapshotToState(tag, snapshot);
      setSelectedThreadId((prev) => pickInitialThreadId(snapshot, prev));
    } finally {
      setIsLoading(false);
      if (selectBoardInFlightRef.current === tag) {
        selectBoardInFlightRef.current = null;
      }
    }
  }, [applySnapshotToState, fetchRosterPage, pickInitialThreadId, syncBoardInBackground]);

  const loadMoreRoster = useCallback(async () => {
    const tag = activeBoardTagRef.current;
    if (!profileTokenRef.current) return;
    const cached = boardCacheRef.current[tag];
    if (!cached?.hasMore || isLoadingMore || rosterPageFetchRef.current) return;

    setIsLoadingMore(true);
    try {
      const snapshot = await fetchRosterPage(tag, cached.nextOffset, ROSTER_SCROLL_LIMIT, true);
      applySnapshotToState(tag, snapshot);
    } catch {
      // skip when another roster fetch is in flight
    } finally {
      setIsLoadingMore(false);
    }
  }, [applySnapshotToState, fetchRosterPage, isLoadingMore]);

  const ensureRosterFillsViewport = useCallback(async () => {
    const tag = activeBoardTagRef.current;
    if (!profileTokenRef.current) return;

    for (let guard = 0; guard < 50; guard++) {
      const el = rosterScrollRef.current;
      const cached = boardCacheRef.current[tag];
      if (!cached?.hasMore) break;
      if (el && isScrollable(el)) break;
      if (rosterPageFetchRef.current) break;

      try {
        const snapshot = await fetchRosterPage(tag, cached.nextOffset, ROSTER_FILL_LIMIT, true);
        applySnapshotToState(tag, snapshot);
      } catch {
        break;
      }

      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
    }
  }, [applySnapshotToState, fetchRosterPage]);

  const registerRosterScrollElement = useCallback((el: HTMLElement | null) => {
    rosterScrollRef.current = el;
  }, []);

  const loadThread = useCallback((threadId: number) => {
    rosterClosedRef.current = false;
    setSelectedThreadId(threadId);
  }, []);

  const closeThread = useCallback(() => {
    rosterClosedRef.current = true;
    setSelectedThreadId(null);
    setSelectedThread(null);
  }, []);

  const zeroThreadUnreadLocally = useCallback((threadId: number) => {
    const patch = (list: EpdsChatThread[]) =>
      list.map((thread) => (thread.id === threadId ? { ...thread, unreadCounter: 0 } : thread));

    setThreads((prev) => patch(prev));

    const tag = activeBoardTagRef.current;
    const cached = boardCacheRef.current[tag];
    if (cached) {
      boardCacheRef.current[tag] = {
        ...cached,
        threads: patch(cached.threads),
        hiddenThreads: patch(cached.hiddenThreads),
      };
    }
  }, []);

  const invalidateBoardRosterCache = useCallback((tag: string) => {
    delete boardCacheRef.current[tag];
  }, []);

  const reloadBoardRosterFromScratch = useCallback(async (tag: string) => {
    const snapshot = await fetchRosterPage(tag, 0, ROSTER_INITIAL_LIMIT, false);
    applySnapshotToState(tag, snapshot);
    return snapshot;
  }, [applySnapshotToState, fetchRosterPage]);

  const refreshOpenThreadContent = useCallback(async () => {
    const threadId = selectedThreadIdRef.current;
    if (!threadId || !profileTokenRef.current) return;

    const data = await epdsApi.chatThread(threadId, unmod);
    setSelectedThread(data.item);
    zeroThreadUnreadLocally(threadId);
  }, [zeroThreadUnreadLocally, unmod]);

  const refreshBoardsList = useCallback(() => {
    return epdsApi.boardsList(unmod).then((data) => {
      setBoards(data.items);
      setBoardTag((prev) => {
        if (data.items.length === 0) return "";
        if (prev !== "" && data.items.some((b) => b.tag === prev)) return prev;
        const next = data.items[0].tag;
        activeBoardTagRef.current = next;
        return next;
      });
      return data.items;
    });
  }, [unmod]);

  const pollBoardsUnread = useCallback(async (full: boolean) => {
    if (!profileTokenRef.current || selectBoardInFlightRef.current) return;

    const items = await refreshBoardsList();
    const activeTag = activeBoardTagRef.current;
    const totalUnread = items.reduce((sum, board) => sum + (board.chatUnreadThreadsCount ?? 0), 0);

    if (prevTotalUnreadRef.current != null
      && totalUnread > prevTotalUnreadRef.current
      && document.visibilityState === "hidden") {
      playUnreadSound();
    }
    prevTotalUnreadRef.current = totalUnread;

    for (const board of items) {
      const count = board.chatUnreadThreadsCount ?? 0;
      const prevCount = prevUnreadThreadsByBoardTagRef.current[board.tag] ?? 0;
      prevUnreadThreadsByBoardTagRef.current[board.tag] = count;

      if (count <= 0) continue;

      // While the tab is hidden we only track unread counts (for the sound);
      // roster/thread reloads run on the full poll when the tab is visible.
      if (!full) continue;

      const isActiveBoard = board.tag === activeTag;
      if (!isActiveBoard && count === prevCount) continue;

      invalidateBoardRosterCache(board.tag);

      if (!isActiveBoard) continue;

      try {
        await reloadBoardRosterFromScratch(board.tag);
        await refreshOpenThreadContent();
      } catch {
        // keep current UI on poll failure
      }
    }
  }, [
    refreshBoardsList,
    invalidateBoardRosterCache,
    reloadBoardRosterFromScratch,
    refreshOpenThreadContent,
  ]);

  useEffect(() => {
    epdsApi.chatSession()
      .then((session) => {
        if (session.ok) {
          setProfileToken("cookie");
        }
      })
      .catch(() => void 0);
  }, []);

  useEffect(() => {
    void refreshBoardsList();
  }, [refreshBoardsList]);

  useEffect(() => {
    if (!profileToken || !boardTag) return;
    void selectBoard(boardTag);
  }, [profileToken, boardTag, selectBoard]);

  useEffect(() => {
    if (!profileToken) return;

    let intervalId: number | undefined;

    const startPolling = () => {
      window.clearInterval(intervalId);
      const visible = document.visibilityState === "visible";
      const delay = visible ? BOARDS_UNREAD_POLL_MS : HIDDEN_BOARDS_UNREAD_POLL_MS;
      intervalId = window.setInterval(() => {
        void pollBoardsUnread(document.visibilityState === "visible");
      }, delay);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        // Catch up immediately: the hidden-tab polls skipped roster reloads.
        void pollBoardsUnread(true);
      }
      startPolling();
    };

    void pollBoardsUnread(document.visibilityState === "visible");
    startPolling();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [profileToken, pollBoardsUnread]);

  useEffect(() => {
    if (!profileToken) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isOverlayOpen()) return;
      closeThread();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [profileToken, closeThread]);

  useEffect(() => {
    if (!selectedThreadId || !profileToken) return;

    let cancelled = false;
    const threadId = selectedThreadId;

    void (async () => {
      try {
        const data = await epdsApi.chatThread(threadId, unmod);
        if (cancelled) return;

        setSelectedThread(data.item);
        zeroThreadUnreadLocally(threadId);
        await syncCurrentBoardRoster();
        if (!cancelled) {
          await refreshBoardsList();
        }
      } catch {
        // keep roster state on load failure
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedThreadId, profileToken, unmod, zeroThreadUnreadLocally, syncCurrentBoardRoster, refreshBoardsList]);

  const messages = useMemo(
    () => (selectedThread ? toChatMessages(selectedThread) : []),
    [selectedThread],
  );
  const isThreadBlocked = Boolean(selectedThread?.isBlocked);
  const lastMessageId = messages.at(-1)?.id;
  const messagesScrollToBottomOn = useMemo(
    () => [selectedThreadId, messages.length, lastMessageId] as const,
    [selectedThreadId, messages.length, lastMessageId],
  );

  const identify = useCallback(async () => {
    const data = await epdsApi.chatIdentify(passphrase);
    if (data.ok) {
      setPassphrase("");
      setProfileToken("cookie");
      await refreshBoardsList();
    }
  }, [passphrase, refreshBoardsList]);

  const markAllRead = useCallback(async () => {
    if (!profileToken || !boardTag || isMarkingAllRead) return;
    setIsMarkingAllRead(true);
    try {
      await epdsApi.chatMarkAllRead(boardTag, unmod);
      await syncCurrentBoardRoster();
      await refreshBoardsList();
    } finally {
      setIsMarkingAllRead(false);
    }
  }, [profileToken, boardTag, unmod, isMarkingAllRead, syncCurrentBoardRoster, refreshBoardsList]);

  const sendMessage = useCallback(async (draft: string): Promise<boolean> => {
    const text = draft.trim();
    if (!boardTag || !text) return false;
    if (selectedThreadId != null && selectedThread?.isBlocked) return false;
    setIsSending(true);
    try {
      const sent = await pissykakaApi.sendPost({
        message: text,
        parentId: selectedThreadId ?? undefined,
        tag: selectedThreadId == null ? boardTag : undefined,
      });

      const isReply = selectedThreadId != null;
      if (isReply) {
        await epdsApi.forceSync(selectedThreadId);
      }

      let createdPostId = parsePissykakaCreatedPostId(sent);
      if (isReply && createdPostId == null) {
        const threadData = await epdsApi.chatThread(selectedThreadId, unmod);
        const replies = threadData.item.replies ?? [];
        if (replies.length > 0) {
          createdPostId = replies[replies.length - 1].id;
        }
      }

      if (createdPostId != null) {
        const threadId = isReply ? selectedThreadId : createdPostId;
        await epdsApi.chatOwnPost(threadId, createdPostId, unmod);
      }

      if (!isReply && createdPostId != null) {
        await epdsApi.forceSync(createdPostId);
      }

      if (isReply && selectedThreadId != null) {
        const data = await epdsApi.chatThread(selectedThreadId, unmod);
        setSelectedThread(data.item);
      } else if (createdPostId != null) {
        setSelectedThreadId(createdPostId);
      }

      await syncCurrentBoardRoster();
      return true;
    } catch {
      return false;
    } finally {
      setIsSending(false);
    }
  }, [
    boardTag,
    selectedThreadId,
    unmod,
    syncCurrentBoardRoster,
    selectedThread,
  ]);

  const submitPosting = useCallback((draft: string) => sendMessage(draft), [sendMessage]);

  const value = useMemo<ChatAppContextValue>(() => ({
    profileToken,
    unmod,
    passphrase,
    setPassphrase,
    identify,

    boards,
    boardTag,
    selectBoard,
    isLoading,
    isLoadingMore,
    hasMoreRoster,
    groupedThreads,

    selectedThreadId,
    loadThread,

    isThreadBlocked,

    markAllRead,
    isMarkingAllRead,

    messages,
    messagesScrollToBottomOn,

    isSending,
    submitPosting,

    registerRosterScrollElement,
    ensureRosterFillsViewport,
    loadMoreRoster,
  }), [
    profileToken,
    unmod,
    passphrase,
    identify,
    boards,
    boardTag,
    selectBoard,
    isLoading,
    isLoadingMore,
    hasMoreRoster,
    groupedThreads,
    selectedThreadId,
    loadThread,
    isThreadBlocked,
    markAllRead,
    isMarkingAllRead,
    messages,
    messagesScrollToBottomOn,
    isSending,
    submitPosting,
    registerRosterScrollElement,
    ensureRosterFillsViewport,
    loadMoreRoster,
  ]);

  return (
    <ChatAppContext.Provider value={value}>
      {children}
    </ChatAppContext.Provider>
  );
};
