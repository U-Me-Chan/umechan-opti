'use client';

import { EpdsPost } from "@umechan/shared";
import styles from './styles.module.css';
import { modalPostFormActionsContext } from "@/utils/contexts/modalPostForm";
import { useContext } from "react";

type Props = {
  post: EpdsPost;
  isAtThread?: boolean;
  isAtBoard?: boolean;
  boardTag?: string;
}

export const QuickReplyLink = (props: Props) => {
  // Actions-only context: stable value, so this component does NOT re-render
  // while the user types in the quick-reply form (there can be hundreds of
  // these links on a thread page).
  const { requestReply } = useContext(modalPostFormActionsContext);

  const handleClick = () => {
    requestReply({
      postId: props.post.id,
      target: props.isAtThread ? 'thread' : props.isAtBoard ? 'board' : null,
      targetId: props.isAtThread ? Number(props.post.parentId) || Number(props.post.id) : null,
      targetTag: props.isAtBoard ? String(props.boardTag) : null,
    });
  };

  return (
    <span className={styles.root} onClick={handleClick} data-post-id={props.post.id}>
      #{props.post.id}
    </span>
  );
}