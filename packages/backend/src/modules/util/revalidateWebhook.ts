import { logger } from "@/core/logger";
import type { NotifyRevalidate, RevalidateWebhookDeps } from "./util.types";

/** Upper bound on the webhook HTTP call so a hung frontend cannot stall force_sync. */
const REVALIDATE_TIMEOUT_MS = 5_000;

/**
 * Builds the force_sync → frontend cache-invalidation webhook.
 *
 * Resolves the thread's board tag, then POSTs {tags:[thread:<id>,board:<tag>]}
 * to the frontend /api/revalidate endpoint so the affected pages drop their
 * stale ISR cache instead of waiting for the TTL. Every failure (missing
 * config, unresolved board, non-2xx response, network error, timeout) is
 * logged and swallowed: force_sync must answer {ok:true} even when the
 * frontend is unreachable, since the frontend ISR TTL is the fallback.
 * Returns a no-op when url or secret is not configured.
 */
export const createRevalidateWebhook = (
  deps: RevalidateWebhookDeps & { url: string; secret: string },
): NotifyRevalidate => {
  const { posts, boards, url, secret } = deps;
  if (!url || !secret) {
    return async () => {};
  }

  return async (threadId: number): Promise<void> => {
    try {
      const tags = [`thread:${threadId}`];
      const boardId = await posts.getBoardIdById(threadId);
      if (boardId != null) {
        const board = await boards.findById(boardId);
        if (board?.tag) tags.push(`board:${board.tag}`);
      }

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-revalidate-secret": secret,
        },
        body: JSON.stringify({ tags }),
        signal: AbortSignal.timeout(REVALIDATE_TIMEOUT_MS),
      });

      if (!response.ok) {
        logger.warn(`[revalidate] frontend responded ${response.status} for thread ${threadId}`);
        return;
      }
      logger.debug(`[revalidate] invalidated ${tags.length} tag(s) for thread ${threadId}`);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      logger.warn(`[revalidate] webhook failed for thread ${threadId}: ${reason}`);
    }
  };
};
