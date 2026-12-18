import type { MediaType } from "@umechan/shared";
import type { createDbConnection } from "./connection";

/**
 * Assembled database connection: the TypeORM DataSource plus every
 * repository bundle. Single source of truth for "what is the db" types.
 */
export type DbConnection = Awaited<ReturnType<typeof createDbConnection>>;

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
