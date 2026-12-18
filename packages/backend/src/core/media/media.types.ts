import type { MediaType } from "@umechan/shared";

/** On-disk file kind for a media object (see core/media/paths.ts). */
export type MediaFileType = "image" | "image_preview" | "video" | "video_preview";

/** A media item as received from the upstream API, before local sync. */
export type IncomingMediaItem = {
  postId: number;
  threadId: number;
  mediaType: MediaType;
  link: string | null;
  preview: string | null;
  skipDownload?: boolean;
};

/** An incoming item after local mirroring (paths + hashes). */
export type SyncedMediaItem = IncomingMediaItem & {
  localPath: string | null;
  localPreviewPath: string | null;
  contentSha256: string | null;
  previewSha256: string | null;
  existingSyncId?: string;
};
