import "@test/support/env";
import net from "node:net";
import path from "node:path";
import { testTmpDir } from "@test/support/env";
import { FORCE_SYNC_LOCK_WAIT_MS, startForceSyncServer } from "@/ipc/server";
import type { ForceSyncServer } from "@/ipc/server";
import {
  ForceSyncBusyError,
  ForceSyncUnavailableError,
  requestForceSync,
} from "@/ipc/client";
import { createSyncLock } from "@/core/utils/syncLock";
import type { CreateSyncServiceReturn } from "@/modules/sync";
import fs from "node:fs";
import { after, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

const stubSync = (partialCalls: number[]) =>
  ({
    updateAll: async () => undefined,
    updatePartial: async (threadId: number) => {
      partialCalls.push(threadId);
    },
  }) as CreateSyncServiceReturn;

/** Flush pending microtasks and socket I/O without mocked timers. */
const flush = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
};

let socketCounter = 0;
const nextSocketPath = () =>
  path.join(testTmpDir, `ipc-test-${process.pid}-${socketCounter++}.sock`);

const openServers: ForceSyncServer[] = [];
const startServer = async (
  syncService: CreateSyncServiceReturn | undefined,
  socketPath: string,
) => {
  const server = await startForceSyncServer({
    socketPath,
    syncService,
    lock: createSyncLock(),
  });
  openServers.push(server);
  return server;
};

after(async () => {
  while (openServers.length > 0) {
    const server = openServers.pop();
    await server?.close();
  }
});

describe("force_sync IPC over UDS", () => {
  it("round-trips a request and runs updatePartial", async () => {
    const socketPath = nextSocketPath();
    const partialCalls: number[] = [];
    await startServer(stubSync(partialCalls), socketPath);

    await requestForceSync(100, socketPath);

    assert.deepEqual(partialCalls, [100]);
    assert.equal(fs.statSync(socketPath).mode & 0o777, 0o600);
  });

  it("answers busy when the lock stays held past the grace period", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const socketPath = nextSocketPath();
      const partialCalls: number[] = [];
      const lock = createSyncLock();
      const server = await startForceSyncServer({
        socketPath,
        syncService: stubSync(partialCalls),
        lock,
      });
      openServers.push(server);

      let releaseHold!: () => void;
      const hold = new Promise<void>((resolve) => {
        releaseHold = resolve;
      });
      const held = lock(() => hold);
      await flush();

      const result = requestForceSync(200, socketPath).catch((err: unknown) => err);
      await flush();

      mock.timers.tick(FORCE_SYNC_LOCK_WAIT_MS);
      const err = await result;
      assert.ok(err instanceof ForceSyncBusyError);

      // Releasing the lock later must NOT trigger the skipped work.
      releaseHold();
      await held;
      await flush();
      assert.deepEqual(partialCalls, [], "queued task must be skipped after busy");
    } finally {
      mock.timers.reset();
    }
  });

  it("completes when the lock frees within the grace period", async () => {
    const socketPath = nextSocketPath();
    const partialCalls: number[] = [];
    const lock = createSyncLock();
    const server = await startForceSyncServer({
      socketPath,
      syncService: stubSync(partialCalls),
      lock,
    });
    openServers.push(server);

    let releaseHold!: () => void;
    const hold = new Promise<void>((resolve) => {
      releaseHold = resolve;
    });
    const held = lock(() => hold);
    await flush();

    const result = requestForceSync(300, socketPath);
    await flush();

    releaseHold();
    await held;
    await result;
    await flush();

    assert.deepEqual(partialCalls, [300]);
  });

  it("answers not-available when the sync service is missing", async () => {
    const socketPath = nextSocketPath();
    await startServer(undefined, socketPath);

    const err = await requestForceSync(400, socketPath).catch((e: unknown) => e);
    assert.ok(err instanceof Error);
    assert.match(err.message, /sync is not available/);
  });

  it("rejects unavailable when no server listens on the socket", async () => {
    const socketPath = nextSocketPath();
    const err = await requestForceSync(1, socketPath).catch((e: unknown) => e);
    assert.ok(err instanceof ForceSyncUnavailableError);
  });

  it("ignores malformed and non-force_sync lines and stays healthy", async () => {
    const socketPath = nextSocketPath();
    const partialCalls: number[] = [];
    await startServer(stubSync(partialCalls), socketPath);

    const raw = net.connect(socketPath);
    await new Promise<void>((resolve) => raw.once("connect", resolve));
    raw.write("not json\n");
    raw.write(`${JSON.stringify({ type: "other", id: "x" })}\n`);
    await flush();

    // The server must still serve a legitimate request afterwards.
    await requestForceSync(7, socketPath);
    assert.deepEqual(partialCalls, [7]);
    raw.destroy();
  });
});

describe("ForceSyncBusyError", () => {
  it("is an Error with a stable name", () => {
    const err = new ForceSyncBusyError();
    assert.ok(err instanceof Error);
    assert.equal(err.name, "ForceSyncBusyError");
    assert.match(err.message, /busy/i);
  });
});
