import fs from "node:fs";
import { isSafeFilename } from "@/core/media/paths";
import { resolveAbsolutePathFromParts } from "@/core/media/storage";
import type { MediaResolveResult, ThreadAccessCheck } from "./media.types";

/** Resolves a media file request to an on-disk path (or a typed failure). */
export class MediaService {
  constructor(private readonly canAccessThread?: ThreadAccessCheck) {}

  resolveFile(threadId: number, filename: string): MediaResolveResult {
    if (!Number.isFinite(threadId) || threadId <= 0) {
      return { ok: false, status: 400, error: "invalid thread id" };
    }
    if (!isSafeFilename(filename)) {
      return { ok: false, status: 400, error: "invalid filename" };
    }
    const absolutePath = resolveAbsolutePathFromParts(threadId, filename);
    if (!absolutePath) {
      return { ok: false, status: 400, error: "invalid path" };
    }
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      return { ok: false, status: 404, error: "not found" };
    }
    return { ok: true, absolutePath };
  }

  async isThreadVisible(threadId: number, unmod: boolean): Promise<boolean> {
    if (!this.canAccessThread) return true;
    return this.canAccessThread(threadId, unmod);
  }
}
