import { Box } from "@/components/layout/Box/Box";
import { FC, memo } from "react";
import styles from "./styles.module.css";
import clsx from "clsx";

type Props = {
  threadId: number;
  chatTitle: string;
  unreadCount: number;
  chatPictureUrl: string;
  lastDateTime: string;
  lastAuthor: string;
  lastText: string;
  isOpened: boolean;
  onSelect: (threadId: number) => void;
}

// memo with primitive props: the roster re-renders on every unread poll,
// panes whose data did not change must not re-render.
export const ChatPane: FC<Props> = memo(function ChatPane(props: Props) {
  const {
    threadId,
    chatTitle,
    unreadCount,
    chatPictureUrl,
    lastDateTime,
    lastAuthor,
    lastText,
    isOpened,
    onSelect,
  } = props;

  return (
    <Box className={clsx(styles.root, isOpened && styles.rootOpened)} flexDirection="row" gap="8px" style={{ maxWidth: '100%' }} onClick={() => onSelect(threadId)}>
      <div className={styles.picture}>
        {Boolean(chatPictureUrl) && (
          <img src={chatPictureUrl} alt="chat picture" className={styles.pictureImg} loading="lazy" decoding="async" width={48} height={48} />
        )}
      </div>

      <span className={styles.datetime}>
        {lastDateTime}
      </span>

      {Boolean(unreadCount) && (
        <div className={styles.unread}>
          {unreadCount}
        </div>
      )}

      <Box flexDirection="column" gap="4px">
        <b className={clsx(styles.ellipsis, styles.title)}>{chatTitle}</b>

        <Box flexDirection="row" gap="4px" style={{ width: '100%' }}>
          <span className={styles.ellipsis}>{lastAuthor}: {lastText}</span>
        </Box>
      </Box>
    </Box>
  );
})
