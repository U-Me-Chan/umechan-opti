'use client';

import { PropsWithChildren, useCallback, useMemo, useState } from "react";
import {
  modalPostFormContext,
  modalPostFormContextDefaultValue,
  ModalPostFormActionsContextType,
  ModalPostFormContextType,
  ModalPostFormReplyRequest,
  modalPostFormActionsContext,
} from "@/utils/contexts/modalPostForm";
import { ImagesGallery, imagesOnPageContext } from "@/utils/contexts/imagesOnPage";
import { ReplyMap, threadReplyMapContext } from "@/utils/contexts/threadReplyMap";
import { MediaModalHostProvider } from "@/components/common/MediaModal/MediaModalHost";
import { PostPointerHost } from "@/components/common/PostPointer/PostPointerHost";

export const AppProviders = (props: PropsWithChildren) => {
  const [formContextValue, setFormContextValue] = useState<Omit<ModalPostFormContextType, 'set'>>(modalPostFormContextDefaultValue);

  // Functional updates keep this callback stable for the whole app lifetime:
  // the actions context value never changes, so reply links never re-render
  // because of form typing.
  const requestReply = useCallback((request: ModalPostFormReplyRequest) => {
    setFormContextValue((prev) => prev.isOpen
      ? { ...prev, message: `${prev.message}\n\n>>${request.postId}` }
      : {
        ...prev,
        isOpen: true,
        message: `>>${request.postId}\n\n`,
        target: request.target,
        targetId: request.targetId,
        targetTag: request.targetTag,
      });
  }, []);

  const actionsContextValue = useMemo<ModalPostFormActionsContextType>(() => ({ requestReply }), [requestReply]);

  return (
    <modalPostFormContext.Provider value={{ ...formContextValue, set: setFormContextValue }}>
      <modalPostFormActionsContext.Provider value={actionsContextValue}>
        <MediaModalHostProvider>
          {props.children}
          <PostPointerHost />
        </MediaModalHostProvider>
      </modalPostFormActionsContext.Provider>
    </modalPostFormContext.Provider>
  );
};

export const ThreadReplyMapWrapper = (props: PropsWithChildren<{ replyMap: ReplyMap }>) => {
  return (
    <threadReplyMapContext.Provider value={{ replyMap: props.replyMap }}>
      {props.children}
    </threadReplyMapContext.Provider>
  );
};

export const ImagesOnPageWrapper = (props: PropsWithChildren<{ gallery: ImagesGallery }>) => {
  return (
    <imagesOnPageContext.Provider value={{ gallery: props.gallery }}>
      {props.children}
    </imagesOnPageContext.Provider>
  );
};