import type { CreateSyncServiceReturn } from "../modules/sync";

export type ApiServerSyncOptions = {
  syncService?: CreateSyncServiceReturn;
  requestForceSync?: (threadId: number) => Promise<void>;
};
