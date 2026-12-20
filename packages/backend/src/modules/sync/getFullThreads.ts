import type { DbConnection } from "@/core/db/db.types";
import type { SyncSource } from "@/sources";
import type { ResponsePost } from "@/sources/contracts";
import { fetchEntitiesFromApiBaseLimit, fetchEntitiesMaxParallelJobs } from "@/core/config";
import { logger } from "@/core/logger";
import { parallelExecutor, parallelForEach } from "@/core/utils/parallelExecutor";

const BOARD_INDEX_MAX_PAGES = 1000;

/**
 * Fetches board thread index page by page. Stops early when `db` is set and an entire page
 * has every thread present in DB with matching updated_at (board list is bump-ordered).
 * Pass `deep` to skip the early-stop and sweep the whole index, so content drift on older
 * pages (moderation/edits that never bumped updated_at) is not missed.
 */
const fetchBoardThreadIndex = async (
  source: SyncSource,
  tag: string,
  db?: DbConnection,
  deep = false,
): Promise<ResponsePost[]> => {
  const list: ResponsePost[] = [];
  const limit = fetchEntitiesFromApiBaseLimit;
  let offset = 0;

  for (let page = 0; page < BOARD_INDEX_MAX_PAGES; page++) {
    const posts = await source.getThreadsList({ tag, offset, limit });
    if (posts.length === 0) break;

    list.push(...posts);
    offset += posts.length;

    if (db && !deep) {
      const storedUpdatedAt = await db.posts.getUpdatedAtByIds(posts.map((t) => t.id));
      const pageFullySynced = posts.every((thread) => {
        const dbUpdatedAt = storedUpdatedAt.get(thread.id);
        return dbUpdatedAt !== undefined && dbUpdatedAt === thread.updated_at;
      });
      if (pageFullySynced) {
        logger.info(
          `Board ${tag} index: stop pagination after page ${page + 1} (${list.length} threads, all unchanged)`,
        );
        break;
      }
    }

    if (posts.length < limit) break;
  }

  return list;
};

export const getFullThreads = async (source: SyncSource) => {
  logger.info("Fetch boards list...");
  const boards = await source.getBoardsList();
  logger.debug(`Fetched ${boards.length} boards`);

  logger.info("Fetch boards threads (short versions)...");
  const boardTags = boards.map((board) => board.tag);
  const shortThreads: ResponsePost[] = (
    await parallelExecutor<ResponsePost[], string>(
      boardTags,
      fetchEntitiesMaxParallelJobs,
      (tag) => () => {
        logger.debug(`Fetch ${tag} threads`);
        return fetchBoardThreadIndex(source, tag);
      },
    )
  ).flatMap((_) => _);

  logger.debug(`Fetched ${shortThreads.length} threads`);

  logger.info("Fetch boards threads (full versions)...");
  const fullThreads: ResponsePost[] = await parallelExecutor(
    shortThreads,
    fetchEntitiesMaxParallelJobs,
    (thread) => () => {
      logger.debug(`Fetch ${thread.board_id}@${thread.id} thread`);
      return source.getThreadPostsList({ threadId: thread.id })
    },
  );

  const totalPostsCount = fullThreads.reduce((sum, thread) => sum + 1 + thread.replies.length, 0);
  logger.debug(`actually_received_posts_count=${totalPostsCount}`);

  return { fullThreads, boards };
};

import type { GetFullThreadsV2Handlers } from "./sync.types";

/**
 * Same fetch sequence as {@link getFullThreads}, but persists incrementally:
 * boards first, then each full thread as soon as it is fetched (no giant fullThreads[]).
 * Short thread rows are only used as a work index and are not passed to handlers.
 *
 * When `db` is passed, skips full fetch if root Post.updatedAt matches index updated_at
 * (assumes board index updated_at reflects whole-thread activity, not OP-only).
 *
 * `options.deep` disables the index early-stop so the whole board index is swept; use it
 * for the periodic deep resync that catches content drift beyond the early-stop horizon.
 */
export const getFullThreadsV2 = async (
  source: SyncSource,
  handlers: GetFullThreadsV2Handlers,
  db?: DbConnection,
  options: { deep?: boolean } = {},
) => {
  logger.info("Fetch boards list...");
  const boards = await source.getBoardsList();
  logger.debug(`Fetched ${boards.length} boards`);
  await handlers.onBoards(boards);

  logger.info("Fetch boards threads (short versions)...");
  const boardTags = boards.map((board) => board.tag);
  const shortThreads: ResponsePost[] = (
    await parallelExecutor<ResponsePost[], string>(
      boardTags,
      fetchEntitiesMaxParallelJobs,
      (tag) => () => {
        logger.debug(`Fetch ${tag} threads`);
        return fetchBoardThreadIndex(source, tag, db, options.deep);
      },
    )
  ).flatMap((_) => _);

  logger.debug(`Fetched ${shortThreads.length} threads (short index only)`);

  let threadsToFetch = shortThreads;
  if (db) {
    // One round-trip: snapshot every root and embedded reply the index carries,
    // so the content-diff below runs without per-thread queries.
    const snapshotIds: number[] = [];
    for (const thread of shortThreads) {
      snapshotIds.push(thread.id);
      for (const reply of thread.replies) {
        snapshotIds.push(reply.id);
      }
    }
    const snapshots = await db.posts.getPostSnapshotsByIds(snapshotIds);
    threadsToFetch = shortThreads.filter((thread) => {
      const root = snapshots.get(thread.id);
      // Thread not stored yet -> full fetch.
      if (!root) return true;
      // Bump-driven change (a new reply or an edit that moved updated_at).
      if (root.updatedAt !== thread.updated_at) return true;
      // Content drift without a bump: upstream moderation (deletePostByOwnerChan)
      // and author edits (updatePostByAuthor) rewrite the text but leave updated_at
      // untouched, so a bump-only filter would never re-fetch them. The board index
      // query selects subject for the root but not for replies, so replies are
      // compared on message/poster only.
      if (root.message !== thread.message) return true;
      if (root.subject !== thread.subject) return true;
      if (root.poster !== thread.poster) return true;
      for (const reply of thread.replies) {
        const replySnap = snapshots.get(reply.id);
        // Reply not stored yet (e.g. a sage reply that never bumped the thread).
        if (!replySnap) return true;
        if (replySnap.message !== reply.message) return true;
        if (replySnap.poster !== reply.poster) return true;
      }
      return false;
    });
    const skipped = shortThreads.length - threadsToFetch.length;
    logger.info(
      `Full sync thread filter: index=${shortThreads.length}, fetch=${threadsToFetch.length}, skipped_unchanged=${skipped}`,
    );
  }

  logger.info("Fetch boards threads (full versions) + persist each...");
  await parallelForEach(threadsToFetch, fetchEntitiesMaxParallelJobs, async (thread) => {
    logger.debug(`Fetch ${thread.board_id}@${thread.id} thread`);
    const full = await source.getThreadPostsList({ threadId: thread.id });
    await handlers.onFullThread(full);
  });

  logger.debug(`persisted_full_threads_count=${threadsToFetch.length}`);
};
