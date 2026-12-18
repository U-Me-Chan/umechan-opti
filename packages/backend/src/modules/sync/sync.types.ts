import type { ResponseBoard, ResponsePost } from "../../sources/contracts";
import type { createSyncService } from "./createSyncService";

/** Public API of the sync module (re-exported by ./index). */
export type CreateSyncServiceReturn = Awaited<ReturnType<typeof createSyncService>>;

/** Streaming handlers used by getFullThreadsV2. */
export type GetFullThreadsV2Handlers = {
  onBoards: (boards: ResponseBoard[]) => Promise<void>;
  onFullThread: (thread: ResponsePost) => Promise<void>;
};