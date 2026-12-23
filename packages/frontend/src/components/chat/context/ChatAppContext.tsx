"use client";

import { createContext } from "react";
import type { EpdsBoard, UnmodFlag } from "@umechan/shared";
import type { ChatMessage, ChatThreadGroup } from "@/utils/chatViewModel";

/**
 * Narrowed to the fields the chat UI actually consumes.
 *
 * The value used to expose ~35 fields, including folder CRUD, thread aliases,
 * hidden threads and a draft `message` — none of which had a single consumer
 * (ChatMessages keeps its draft in local state). Every extra field was a
 * useMemo dependency: any change re-created the context value and re-rendered
 * all four consumers (ChatApp, ChatLogin, ChatRoster, ChatMessages), including
 * on every 5s unread poll. Dead state was removed from both this type and the
 * provider; the roster cache still carries server-provided folders/hidden
 * threads internally where grouping needs them.
 */
export type ChatAppContextValue = {
  profileToken: string | null;
  unmod: UnmodFlag;
  passphrase: string;
  setPassphrase: (value: string) => void;
  identify: () => Promise<void>;

  boards: EpdsBoard[];
  boardTag: string;
  selectBoard: (tag: string) => void;
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMoreRoster: boolean;
  groupedThreads: ChatThreadGroup[];

  selectedThreadId: number | null;
  loadThread: (threadId: number) => void;

  isThreadBlocked: boolean;

  markAllRead: () => Promise<void>;
  isMarkingAllRead: boolean;

  messages: ChatMessage[];
  messagesScrollToBottomOn: readonly [number | null, number, number | undefined];

  isSending: boolean;
  submitPosting: (draft: string) => Promise<boolean>;

  registerRosterScrollElement: (el: HTMLElement | null) => void;
  ensureRosterFillsViewport: () => Promise<void>;
  loadMoreRoster: () => Promise<void>;
};

export const ChatAppContext = createContext<ChatAppContextValue | null>(null);