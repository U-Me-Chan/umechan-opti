/**
 * Types of the force_sync IPC layer (src/ipc/). Single source of truth:
 * client.ts and server.ts import from this module and never declare or
 * export types.
 *
 * Wire format: JSON Lines over a Unix domain socket — one JSON object per
 * line, "\n"-terminated. The same shapes are used by the API process
 * (client) and the sync process (server).
 */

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
  /** The sync process is mid-full-sync; the request stayed queued past the grace period. */
  busy?: boolean;
};
