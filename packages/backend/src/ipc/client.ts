import net from "node:net";
import { randomUUID } from "node:crypto";
import { syncSocketPath } from "@/core/config";
import type { ForceSyncRequest, ForceSyncResponse } from "./ipc.types";

/**
 * force_sync IPC client (API process side).
 *
 * Sends a force_sync request to the sync process over a Unix domain
 * socket and waits for the matching response (matched by id). The sync
 * process answers ok | busy | error; see ipc/server.ts.
 */

const FORCE_SYNC_IPC_TIMEOUT_MS = 120_000;

/** Rejected when the sync process reports it is mid-full-sync (busy past the grace period). */
export class ForceSyncBusyError extends Error {
  constructor() {
    super("force_sync sync process is busy (full sync in progress)");
    this.name = "ForceSyncBusyError";
  }
}

/** Rejected when the sync process cannot be reached (socket missing / refused). */
export class ForceSyncUnavailableError extends Error {
  constructor(detail?: string) {
    super(`force_sync sync process is not available${detail ? ` (${detail})` : ""}`);
    this.name = "ForceSyncUnavailableError";
  }
}

export const requestForceSync = (
  threadId: number,
  socketPath: string = syncSocketPath,
): Promise<void> =>
  new Promise((resolve, reject) => {
    const id = randomUUID();
    const socket = net.connect(socketPath);
    let buffer = "";
    let done = false;

    const cleanup = () => {
      done = true;
      clearTimeout(timer);
      socket.destroy();
    };

    const timer = setTimeout(() => {
      if (done) return;
      cleanup();
      reject(new Error("force_sync IPC timeout"));
    }, FORCE_SYNC_IPC_TIMEOUT_MS);

    socket.on("error", (err: Error) => {
      if (done) return;
      cleanup();
      reject(new ForceSyncUnavailableError(err.message));
    });

    socket.on("connect", () => {
      const request = { type: "force_sync", id, threadId } satisfies ForceSyncRequest;
      socket.write(`${JSON.stringify(request)}\n`);
    });

    socket.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const idx = buffer.indexOf("\n");
      if (idx === -1) return;

      let response: ForceSyncResponse;
      try {
        response = JSON.parse(buffer.slice(0, idx)) as ForceSyncResponse;
      } catch {
        return;
      }
      if (response?.type !== "force_sync_result" || response.id !== id) {
        return;
      }

      cleanup();
      if (response.ok) {
        resolve();
        return;
      }
      if (response.busy) {
        reject(new ForceSyncBusyError());
        return;
      }
      reject(new Error(response.error ?? "force_sync failed on the sync process"));
    });
  });
