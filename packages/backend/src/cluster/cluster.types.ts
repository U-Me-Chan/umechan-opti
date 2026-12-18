/**
 * Types of the cluster layer. Single source of truth: logic files here
 * (ipc.ts, syncLock.ts, cluster.ts) import from this module.
 */

/** Serializes sync work on the primary (one sync at a time). */
export type SyncLock = <T>(fn: () => Promise<T>) => Promise<T>;

export type ForceSyncRequest = {
  type: "force_sync";
  id: string;
  threadId: number;
};

export type ForceSyncResponse = {
  type: "force_sync_result";
  id: string;
  ok: boolean;
  error?: string;
  /** Primary is mid-full-sync; the request stayed queued past the grace period. */
  busy?: boolean;
};
