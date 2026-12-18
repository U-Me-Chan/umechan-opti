import type { ResponseBoard, ResponsePost } from "./contracts";

/**
 * Data-source contract for the sync pipeline. Everything the sync needs
 * from the outside world is described here; see ./contracts for the wire
 * formats of the upstream EPDS API.
 */
export type SyncSource = {
  getBoardsList: () => Promise<ResponseBoard[]>;
  getThreadsList: (params: { tag: string; offset: number; limit: number }) => Promise<ResponsePost[]>;
  getThreadPostsList: (params: { threadId: number }) => Promise<ResponsePost>;
};

export type CreateRestSourceParams = {
  baseUrl: string;
};
