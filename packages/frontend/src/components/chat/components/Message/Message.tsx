import { PostMedia } from "@/components/common/PostMedia/PostMedia";
import { Box } from "@/components/layout/Box/Box";
import { formatDateTime } from "@/types/formatDateTime";
import { ChatMessage } from "@/utils/chatViewModel";
import { FC, memo, lazy, Suspense } from "react";
import { useChatApp } from "../../context/useChatApp";

// The textlint markdown parser (~27 KB gzip) is fetched on demand — the
// first rendered message triggers the load. Until the chunk arrives the raw
// message text is shown (progressive enhancement: most chat messages are
// plain text, so the fallback is already readable).
const PostMDContent = lazy(() =>
  import("@/components/common/PostMDContent/PostMDContent").then((m) => ({ default: m.PostMDContent })),
);

type Props = {
  message: ChatMessage;
  onQuoteClick: (messageId: number) => void;
};

// memo: `message` objects are stable (built once per selected thread) and
// onQuoteClick is a stable callback, so a message subtree only re-renders
// when its own data changes.
export const Message: FC<Props> = memo(function Message({ message, onQuoteClick }: Props) {
  const { unmod } = useChatApp();
  return (
    <Box flexDirection="column" gap="6px" style={{ width: 'fit-content', maxWidth: 'calc(100vw - 364px)' }}>
      <Box flexDirection="column" gap="6px" style={{ width: 'fit-content' }}>
        {message.media?.map((item) => (
          <Box key={item.id} style={{ backgroundColor: "var(--chat-message-bg)", borderRadius: '4px', padding: "6px", width: 'fit-content' }}>
            <PostMedia mediaItem={item} disableGlobalModal={true} unmod={unmod === "true"} />
          </Box>
        ))}
      </Box>

      {message.message.trim() !== "" && (
        <Box flexDirection="column" gap="6px" style={{ backgroundColor: "var(--chat-message-bg)", borderRadius: '4px', padding: "6px 12px", width: 'fit-content' }}>
          <Suspense fallback={<span style={{ whiteSpace: "pre-wrap" }}>{message.message}</span>}>
            <PostMDContent message={message.message} isUnmod="true" />
          </Suspense>
        </Box>
      )}

      <Box style={{ alignItems: 'baseline', gap: "32px" }} justifyContent="space-between">
        <Box style={{ cursor: "pointer" }} onClick={() => onQuoteClick(message.id)}>
          <span style={{ color: 'var(--chat-active)', fontSize: '12px' }}>
            &gt;&gt;{message.id}
          </span>
        </Box>

        <Box gap="4px" style={{ alignSelf: 'flex-end', alignItems: 'baseline' }}>
          {message.poster !== "Anonymous" && message.poster !== "⬛⬛⬛⬛⬛⬛⬛⬛⬛" ? (
            <span style={{ color: 'var(--chat-active)' }}>
              <b>{message.poster || "Anonymous"}</b>
            </span>
          ) : null}

          {message.subject !== undefined && message.subject !== "⬛⬛⬛⬛⬛⬛⬛⬛⬛" ? <span>
            {message.subject}
          </span> : null}
          
          <span style={{ fontSize: '10px' }}>{formatDateTime(message.timestamp)}</span>
        </Box>
      </Box>
    </Box>
  );
});
