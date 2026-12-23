import type { ResponsePost } from "@/sources/contracts";
import type { PostSyncSnapshot, SyncedMediaInput } from "@/core/db/db.types";
import { DataSource, In } from "typeorm";
import { Media } from "@/core/db/entities/Media";
import { Post } from "@/core/db/entities/Post";
import { deleteFilesForMedia } from "@/core/media/storage";
import { mediaSyncIdFromNaturalKey } from "@/core/utils/syncIds";
import { diffColumns, snapshotColumns } from "@/core/db/journal/diff";
import { insertJournalEntries, newRunId } from "@/core/db/journal/journal";
import type { JournalEntry } from "@/core/db/journal/journal.types";

const stickyBlockedFromResponse = (post: ResponsePost) => ({
  isSticky: Boolean(post.is_sticky),
  isBlocked: Boolean(post.is_blocked),
});

/** SQLite default SQLITE_MAX_VARIABLE_NUMBER is 999. */
const SQL_IN_CHUNK_SIZE = 500;
const SQL_UPSERT_CHUNK_SIZE = 50;

const chunkArray = <T>(items: T[], chunkSize: number): T[][] => {
  if (chunkSize <= 0) return [items];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
};

/**
 * The Post columns the sync upserts. This is also the exact set of columns the
 * change journal diffs, so the upsert list and the journal list can never drift
 * apart.
 */
const POST_SYNC_COLUMNS = [
  "boardId",
  "poster",
  "posterVerified",
  "message",
  "messageTruncated",
  "subject",
  "timestamp",
  "parentId",
  "updatedAt",
  "isSticky",
  "isBlocked",
];

/** The Media columns the change journal records. */
const MEDIA_JOURNALED_COLUMNS = ["urlOrigin", "urlPreview", "mediaType", "postId"];

const postRowFromResponse = (post: ResponsePost) => ({
  id: post.id,
  boardId: post.board_id,
  poster: post.poster,
  posterVerified: post.is_verify,
  message: post.message,
  messageTruncated: post.truncated_message,
  subject: post.subject,
  timestamp: Number(post.timestamp),
  parentId: post.parent_id || null,
  updatedAt: post.updated_at,
  ...stickyBlockedFromResponse(post),
});

export const dbModelPosts = (dataSource: DataSource) => ({
  getExistingIds: async (ids: number[]) => {
    if (!ids.length) return new Set<number>();
    const result = new Set<number>();
    for (const chunk of chunkArray(ids, SQL_IN_CHUNK_SIZE)) {
      const rows = await dataSource
        .getRepository(Post)
        .createQueryBuilder("post")
        .select("post.id", "id")
        .where("post.id IN (:...ids)", { ids: chunk })
        .getRawMany<{ id: number }>();
      for (const row of rows) {
        result.add(Number(row.id));
      }
    }
    return result;
  },
  getUpdatedAtByIds: async (ids: number[]) => {
    if (!ids.length) return new Map<number, number>();
    const result = new Map<number, number>();
    for (const chunk of chunkArray(ids, SQL_IN_CHUNK_SIZE)) {
      const rows = await dataSource
        .getRepository(Post)
        .createQueryBuilder("post")
        .select(["post.id", "post.updatedAt"])
        .where("post.id IN (:...ids)", { ids: chunk })
        .getMany();
      for (const row of rows) {
        result.set(Number(row.id), row.updatedAt);
      }
    }
    return result;
  },
  getPostSnapshotsByIds: async (ids: number[]) => {
    const result = new Map<number, PostSyncSnapshot>();
    if (!ids.length) return result;
    for (const chunk of chunkArray(ids, SQL_IN_CHUNK_SIZE)) {
      const rows = await dataSource
        .getRepository(Post)
        .createQueryBuilder("post")
        .select("post.id", "id")
        .addSelect("post.updatedAt", "updatedAt")
        .addSelect("post.message", "message")
        .addSelect("post.subject", "subject")
        .addSelect("post.poster", "poster")
        .where("post.id IN (:...ids)", { ids: chunk })
        .getRawMany();
      for (const row of rows) {
        result.set(Number(row.id), {
          updatedAt: Number(row.updatedAt),
          message: row.message ?? "",
          subject: row.subject ?? "",
          poster: row.poster ?? "",
        });
      }
    }
    return result;
  },
  getById: async (id: number) => {
    return dataSource.getRepository(Post).findOne({ where: { id } });
  },
  /** Board id a post belongs to, or null when the post is absent. */
  getBoardIdById: async (id: number): Promise<number | null> => {
    const row = await dataSource
      .getRepository(Post)
      .createQueryBuilder("post")
      .select("post.boardId", "boardId")
      .where("post.id = :id", { id })
      .getRawOne<{ boardId: string | null }>();
    return row?.boardId != null ? Number(row.boardId) : null;
  },
  insert: async (post: ResponsePost) => {
    const postRepository = dataSource.getRepository(Post);
    const newPost = postRepository.create({
      id: post.id,
      boardId: post.board_id,
      poster: post.poster,
      posterVerified: post.is_verify,
      message: post.message,
      messageTruncated: post.truncated_message,
      subject: post.subject,
      timestamp: Number(post.timestamp),
      parentId: post.parent_id || null,
      updatedAt: post.updated_at,
      ...stickyBlockedFromResponse(post),
    });
    return postRepository.save(newPost);
  },
  update: async (post: ResponsePost) => {
    const postRepository = dataSource.getRepository(Post);
    await postRepository.update(
      { id: post.id },
      {
        poster: post.poster,
        posterVerified: post.is_verify,
        message: post.message,
        messageTruncated: post.truncated_message,
        subject: post.subject,
        timestamp: Number(post.timestamp),
        updatedAt: post.updated_at,
        ...stickyBlockedFromResponse(post),
      },
    );
    return postRepository.findOne({ where: { id: post.id } });
  },
  isExist: async (post: ResponsePost) => {
    const postRepository = dataSource.getRepository(Post);
    const count = await postRepository.count({
      where: { id: post.id },
    });
    return count > 0;
  },
  existsById: async (id: number) => {
    const count = await dataSource.getRepository(Post).count({ where: { id } });
    return count > 0;
  },
  deleteById: async (id: number) => {
    await dataSource.transaction(async (manager) => {
      const mediaRows = await manager.getRepository(Media).find({ where: { postId: id } });
      for (const row of mediaRows) {
        await deleteFilesForMedia(row);
      }
      await manager.getRepository(Media).delete({ postId: id });
      await manager.getRepository(Post).delete({ id });
    });
  },
  updateBoardId: async (postId: number, boardId: number) => {
    await dataSource.getRepository(Post).update({ id: postId }, { boardId });
    return dataSource.getRepository(Post).findOne({ where: { id: postId } });
  },
  upsertMany: async (posts: ResponsePost[]) => {
    if (!posts.length) return;
    for (const chunk of chunkArray(posts, SQL_UPSERT_CHUNK_SIZE)) {
      await dataSource
        .createQueryBuilder()
        .insert()
        .into(Post)
        .values(chunk.map((post) => postRowFromResponse(post)))
        .orUpdate(POST_SYNC_COLUMNS, ["id"])
        .execute();
    }
  },
  syncPostsAndMedia: async (
    posts: ResponsePost[],
    mediaItems: SyncedMediaInput[],
    runId?: string,
  ) => {
    if (!posts.length) return;

    const effectiveRunId = runId ?? newRunId();
    const now = Date.now();
    const mediaByPostId = new Map<number, SyncedMediaInput[]>();
    for (const item of mediaItems) {
      const bucket = mediaByPostId.get(item.postId) ?? [];
      bucket.push(item);
      mediaByPostId.set(item.postId, bucket);
    }

    const journalEntries: JournalEntry[] = [];

    await dataSource.transaction(async (manager) => {
      // Capture the previous values of every post BEFORE the upsert overwrites
      // them, so the journal can record exactly what the sync is about to
      // change (a post moved between boards, an edited message, ...). Brand-new
      // posts have no previous data and are intentionally not journaled.
      const existingPostById = new Map<number, Post>();
      for (const chunk of chunkArray(posts.map((post) => post.id), SQL_IN_CHUNK_SIZE)) {
        const rows = await manager.getRepository(Post).find({ where: { id: In(chunk) } });
        for (const row of rows) existingPostById.set(Number(row.id), row);
      }

      for (const postChunk of chunkArray(posts, SQL_UPSERT_CHUNK_SIZE)) {
        for (const post of postChunk) {
          const existing = existingPostById.get(post.id);
          if (!existing) continue;
          const changes = diffColumns(existing, postRowFromResponse(post), POST_SYNC_COLUMNS);
          if (changes) {
            journalEntries.push({
              tableName: "Post",
              recordKey: String(post.id),
              op: "UPDATE",
              changes,
            });
          }
        }

        await manager
          .createQueryBuilder()
          .insert()
          .into(Post)
          .values(postChunk.map((post) => postRowFromResponse(post)))
          .orUpdate(POST_SYNC_COLUMNS, ["id"])
          .execute();

        const postIds = postChunk.map((post) => post.id);
        const existingMedia = await manager.getRepository(Media).find({
          where: { postId: In(postIds) },
        });
        const existingByNatural = new Map(
          existingMedia.map((m) => [
            `${Number(m.postId)}:${m.mediaType}:${m.urlOrigin ?? ""}`,
            m,
          ]),
        );

        const keepSyncIds = new Set<string>();
        const chunkMedia = postChunk.flatMap((post) => mediaByPostId.get(post.id) ?? []);

        for (const item of chunkMedia) {
          const natural = `${item.postId}:${item.mediaType}:${item.link ?? ""}`;
          const existing = existingByNatural.get(natural);
          const syncId =
            item.existingSyncId ||
            existing?.syncId ||
            mediaSyncIdFromNaturalKey(item.postId, item.mediaType, item.link);
          keepSyncIds.add(syncId);
          const updatedAt = now;
          if (existing) {
            const changes = diffColumns(
              existing,
              {
                urlOrigin: item.link,
                urlPreview: item.preview,
                mediaType: item.mediaType,
                postId: item.postId,
              },
              MEDIA_JOURNALED_COLUMNS,
            );
            if (changes) {
              journalEntries.push({
                tableName: "Media",
                recordKey: String(existing.id),
                op: "UPDATE",
                changes,
              });
            }
            await manager.getRepository(Media).update(
              { id: existing.id },
              {
                syncId,
                mediaType: item.mediaType,
                urlOrigin: item.link,
                urlPreview: item.preview,
                localPath: item.localPath ?? null,
                localPreviewPath: item.localPreviewPath ?? null,
                contentSha256: item.contentSha256 ?? null,
                previewSha256: item.previewSha256 ?? null,
                postId: item.postId,
                updatedAt,
              },
            );
          } else {
            await manager.getRepository(Media).save(
              manager.getRepository(Media).create({
                syncId,
                mediaType: item.mediaType,
                urlOrigin: item.link,
                urlPreview: item.preview,
                localPath: item.localPath ?? null,
                localPreviewPath: item.localPreviewPath ?? null,
                contentSha256: item.contentSha256 ?? null,
                previewSha256: item.previewSha256 ?? null,
                postId: item.postId,
                updatedAt,
              }),
            );
          }
        }

        for (const existing of existingMedia) {
          if (keepSyncIds.has(existing.syncId)) continue;
          // The upstream dropped this media row: snapshot its old values before
          // removing it, so they are not lost forever.
          journalEntries.push({
            tableName: "Media",
            recordKey: String(existing.id),
            op: "DELETE",
            changes: snapshotColumns(existing, MEDIA_JOURNALED_COLUMNS),
          });
          await deleteFilesForMedia(existing);
          await manager.getRepository(Media).delete({ id: existing.id });
        }
      }

      // Written inside the same transaction as the upserts, so the journal and
      // the data stay consistent even if one of them fails.
      await insertJournalEntries(manager, journalEntries, effectiveRunId);
    });
  },
});
