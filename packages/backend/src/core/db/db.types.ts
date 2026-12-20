import type { MediaType } from "@umechan/shared";
import type { createDbConnection } from "./connection";

/**
 * Assembled database connection: the TypeORM DataSource plus every
 * repository bundle. Single source of truth for "what is the db" types.
 */
export type DbConnection = Awaited<ReturnType<typeof createDbConnection>>;

/**
 * Per-post snapshot the sync content-diff reads from the DB. Enough to decide
 * whether an indexed short thread (root + its latest replies) changed in content
 * even when its updated_at did not move: upstream moderation and author edits
 * rewrite message/subject/poster without bumping updated_at.
 */
export type PostSyncSnapshot = {
  updatedAt: number;
  message: string;
  subject: string;
  poster: string;
};

/** Input shape for db.posts.syncPostsAndMedia. */
export type SyncedMediaInput = {
  postId: number;
  mediaType: MediaType;
  link: string | null;
  preview: string | null;
  localPath?: string | null;
  localPreviewPath?: string | null;
  contentSha256?: string | null;
  previewSha256?: string | null;
  existingSyncId?: string;
};
