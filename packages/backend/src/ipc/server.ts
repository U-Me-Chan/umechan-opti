import net from "node:net";
import fs from "node:fs";
import { logger } from "@/core/logger";
import type { CreateSyncServiceReturn } from "@/modules/sync";
import type { SyncLock } from "@/core/utils/syncLock";
import type { ForceSyncRequest, ForceSyncResponse } from "./ipc.types";

/**
 * force_sync IPC server (sync process side).
 *
 * Listens on a Unix domain socket and runs every incoming force_sync
 * request through the shared SyncLock, so periodic full sync and
 * on-demand syncs never write to SQLite at the same time.
 */

const FORCE_SYNC_LOCK_WAIT_MS = 30_000;

/**
 * How long a force_sync request may stay queued behind a running sync on
 * the sync process before we answer "busy" instead of letting the API
 * process hit its 120s IPC timeout (which surfaces as an opaque 500).
 */
export { FORCE_SYNC_LOCK_WAIT_MS };

const isForceSyncRequest = (msg: unknown): msg is ForceSyncRequest =>
  typeof msg === "object" &&
  msg !== null &&
  (msg as ForceSyncRequest).type === "force_sync" &&
  typeof (msg as ForceSyncRequest).id === "string" &&
  typeof (msg as ForceSyncRequest).threadId === "number";

export type ForceSyncServer = {
  socketPath: string;
  close: () => Promise<void>;
};

export const startForceSyncServer = async (opts: {
  socketPath: string;
  syncService?: CreateSyncServiceReturn;
  lock: SyncLock;
}): Promise<ForceSyncServer> => {
  const { socketPath, syncService, lock } = opts;

  // Remove a stale socket left behind by a previously crashed process;
  // otherwise listen() fails with EADDRINUSE.
  fs.rmSync(socketPath, { force: true });

  const connections = new Set<net.Socket>();

  const server = net.createServer((socket) => {
    connections.add(socket);
    socket.on("close", () => connections.delete(socket));

    let buffer = "";

    const handleLine = (line: string) => {
      let msg: unknown;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (!isForceSyncRequest(msg)) {
        return;
      }
      handleForceSyncRequest(socket, msg, syncService, lock);
    };

    socket.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      let idx = buffer.indexOf("\n");
      while (idx !== -1) {
        handleLine(buffer.slice(0, idx));
        buffer = buffer.slice(idx + 1);
        idx = buffer.indexOf("\n");
      }
    });
  });

  const handleForceSyncRequest = (
    socket: net.Socket,
    msg: ForceSyncRequest,
    syncService: CreateSyncServiceReturn | undefined,
    lock: SyncLock,
  ) => {
    let settled = false;
    let started = false;

    const respond = (response: ForceSyncResponse) => {
      if (settled) return;
      settled = true;
      socket.write(`${JSON.stringify(response)}\n`);
    };

    // Honest busy signal: if the request is still queued behind a long-running
    // sync after the grace period, tell the API process immediately (it answers
    // 503) instead of letting it time out with an opaque 500. Once the work
    // has started we let it run to completion (updatePartial is quick and the
    // client's own IPC timeout still guards it).
    const timer = setTimeout(() => {
      if (settled || started) {
        return;
      }
      logger.warn(
        `[IPC] force_sync thread ${msg.threadId} stayed queued past ${FORCE_SYNC_LOCK_WAIT_MS}ms, answering busy`,
      );
      respond({ type: "force_sync_result", id: msg.id, ok: false, busy: true });
    }, FORCE_SYNC_LOCK_WAIT_MS);

    void lock(async () => {
      started = true;
      if (settled) {
        return; // busy already reported; skip the now-useless work
      }
      try {
        if (!syncService) {
          throw new Error("sync is not available");
        }
        logger.info(`[IPC] force_sync thread ${msg.threadId}`);
        await syncService.updatePartial(msg.threadId);
        clearTimeout(timer);
        respond({ type: "force_sync_result", id: msg.id, ok: true });
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        logger.error(`[IPC] force_sync failed for thread ${msg.threadId}: ${error}`);
        clearTimeout(timer);
        respond({ type: "force_sync_result", id: msg.id, ok: false, error });
      }
    });
  };

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => {
      // Owner-only: other local users must not enqueue force_sync over the UDS.
      fs.chmodSync(socketPath, 0o600);
      server.off("error", reject);
      resolve();
    });
  });
  logger.info(`force_sync IPC server listening on ${socketPath}`);

  return {
    socketPath,
    close: async () => {
      for (const socket of connections) {
        socket.destroy();
      }
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(socketPath, { force: true });
    },
  };
};
