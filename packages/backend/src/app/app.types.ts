/**
 * Types of the composition layer (app/). Single source of truth: logic
 * files here import from this module and never declare or export types.
 */

/** Nest-style lifecycle hooks for app modules. */
export interface AppLifecycle {
  onInit?(): void | Promise<void>;
  onShutdown?(): void | Promise<void>;
}

/** force_sync delegation to the sync process; omit when sync is unavailable. */
export type ApiServerSyncOptions = {
  requestForceSync?: (threadId: number) => Promise<void>;
};

/** Options of the API process composition (api.app.module.ts). */
export type ApiAppOptions = {
  listenPort?: number;
  listenHost?: string;
  /** force_sync delegation to the sync process (UDS IPC); omit if unreachable. */
  sync?: ApiServerSyncOptions;
};

/** Options of the sync process composition (sync.app.module.ts). */
export type SyncAppOptions = {
  noFullSync?: boolean;
};
