import type { MediaType } from "@umechan/shared";
import { DataSource, In } from "typeorm";
import { Media } from "@/core/db/entities/Media";
import { Post } from "@/core/db/entities/Post";
import { deleteFilesForMedia } from "@/core/media/storage";
import { mediaSyncIdFromNaturalKey } from "@/core/utils/syncIds";

const SQL_IN_CHUNK_SIZE = 500;

const chunkArray = <T>(items: T[], chunkSize: number): T[][] => {
  if (chunkSize <= 0) return [items];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
};

export const stripLocalFilesForBoard = async (
  dataSource: DataSource,
  boardId: number,
): Promise<void> => {
  const postRows = await dataSource
    .getRepository(Post)
    .createQueryBuilder("post")
    .select("post.id", "id")
    .where("post.boardId = :boardId", { boardId })
    .getRawMany<{ id: unknown }>();
  const postIds = postRows.map((row) => Number(row.id)).filter((id) => Number.isFinite(id));
  if (!postIds.length) return;

  const mediaRepo = dataSource.getRepository(Media);
  const rows: Media[] = [];
  for (const chunk of chunkArray(postIds, SQL_IN_CHUNK_SIZE)) {
    rows.push(...(await mediaRepo.find({ where: { postId: In(chunk) } })));
  }

  for (const row of rows) {
    if (!row.localPath && !row.localPreviewPath) continue;
    await deleteFilesForMedia(row);
    await mediaRepo.update({ id: row.id }, { localPath: null, localPreviewPath: null });
  }
};

export const dbModelMedia = (dataSource: DataSource) => ({
  insert: async (
    mediaData: { link: string | null; preview: string | null },
    postId: number,
    mediaType: MediaType,
  ) => {
    const mediaRepository = dataSource.getRepository(Media);
    const syncId = mediaSyncIdFromNaturalKey(postId, mediaType, mediaData.link);
    const newMedia = mediaRepository.create({
      syncId,
      mediaType,
      urlOrigin: mediaData.link,
      urlPreview: mediaData.preview,
      postId,
      updatedAt: Date.now(),
    });
    return mediaRepository.save(newMedia);
  },
  getByPostIds: async (postIds: number[]): Promise<Media[]> => {
    if (!postIds.length) return [];
    const result: Media[] = [];
    for (const chunk of chunkArray(postIds, SQL_IN_CHUNK_SIZE)) {
      const rows = await dataSource.getRepository(Media).find({
        where: { postId: In(chunk) },
      });
      result.push(...rows);
    }
    return result;
  },
  getByPostId: async (postId: number): Promise<Media[]> => {
    return dataSource.getRepository(Media).find({ where: { postId } });
  },
  deleteLocalFilesByPostId: async (postId: number) => {
    const rows = await dataSource.getRepository(Media).find({ where: { postId } });
    for (const row of rows) {
      await deleteFilesForMedia(row);
    }
  },
  dropByPostId: async (postId: number) => {
    const mediaRepository = dataSource.getRepository(Media);
    return mediaRepository.delete({
      postId,
    });
  },
  stripLocalFilesForBoard: async (boardId: number) => {
    await stripLocalFilesForBoard(dataSource, boardId);
  },
  replaceForPosts: async (
    mediaItems: Array<{
      postId: number;
      mediaType: MediaType;
      link: string | null;
      preview: string | null;
      localPath?: string | null;
      localPreviewPath?: string | null;
      contentSha256?: string | null;
      previewSha256?: string | null;
    }>,
    postIds: number[],
  ) => {
    const existing = postIds.length
      ? await dataSource.getRepository(Media).find({ where: { postId: In(postIds) } })
      : [];
    const keep = new Set(
      mediaItems.map((item) => mediaSyncIdFromNaturalKey(item.postId, item.mediaType, item.link)),
    );
    for (const row of existing) {
      if (!keep.has(row.syncId)) {
        await deleteFilesForMedia(row);
        await dataSource.getRepository(Media).delete({ id: row.id });
      }
    }
    const now = Date.now();
    for (const item of mediaItems) {
      const syncId = mediaSyncIdFromNaturalKey(item.postId, item.mediaType, item.link);
      const found = existing.find((e) => e.syncId === syncId);
      if (found) {
        await dataSource.getRepository(Media).update(
          { id: found.id },
          {
            mediaType: item.mediaType,
            urlOrigin: item.link,
            urlPreview: item.preview,
            localPath: item.localPath ?? null,
            localPreviewPath: item.localPreviewPath ?? null,
            contentSha256: item.contentSha256 ?? null,
            previewSha256: item.previewSha256 ?? null,
            updatedAt: now,
          },
        );
      } else {
        await dataSource.getRepository(Media).save(
          dataSource.getRepository(Media).create({
            syncId,
            mediaType: item.mediaType,
            urlOrigin: item.link,
            urlPreview: item.preview,
            localPath: item.localPath ?? null,
            localPreviewPath: item.localPreviewPath ?? null,
            contentSha256: item.contentSha256 ?? null,
            previewSha256: item.previewSha256 ?? null,
            postId: item.postId,
            updatedAt: now,
          }),
        );
      }
    }
  },
});
