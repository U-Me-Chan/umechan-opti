import { createContext } from "react";

export type ModalPostFormContextType = {
  isOpen: boolean;
  target: 'board' | 'thread' | null;
  targetId: number | null;
  targetTag: string | null;
  nickname: string | null;
  message: string | null;
  subject: string | null;
  sage: boolean | null;
  separatePictures: boolean | null;
  files: FileList | null;
  set: (args: Omit<ModalPostFormContextType, 'set'>) => void;
}

export const modalPostFormContextDefaultValue = {
  isOpen: false,
  target: null,
  targetId: null,
  targetTag: null,
  nickname: null,
  message: '',
  subject: '',
  sage: false,
  separatePictures: false,
  files: null,
  set: () => void 0,
};

export const modalPostFormContext = createContext<ModalPostFormContextType>(modalPostFormContextDefaultValue);

export type ModalPostFormReplyRequest = {
  postId: number;
  target: 'board' | 'thread' | null;
  targetId: number | null;
  targetTag: string | null;
};

export type ModalPostFormActionsContextType = {
  requestReply: (request: ModalPostFormReplyRequest) => void;
};

/**
 * Stable actions-only context. Consumers that just open the form or append a
 * quote (QuickReplyLink — there can be hundreds per page) subscribe to this
 * instead of the form state, so every keystroke inside the form does not
 * re-render them all.
 */
export const modalPostFormActionsContext = createContext<ModalPostFormActionsContextType>({
  requestReply: () => void 0,
});
