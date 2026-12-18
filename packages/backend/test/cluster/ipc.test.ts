import "@test/support/env";
import type { Worker } from "node:cluster";
import type { CreateSyncServiceReturn } from "@/modules/sync";
import {
  FORCE_SYNC_LOCK_WAIT_MS,
  ForceSyncBusyError,
  handleForceSyncMessage,
} from "@/cluster/ipc";
import type { ForceSyncResponse } from "@/cluster/cluster.types";
import { createSyncLock } from "@/cluster/syncLock";
import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";

const makeWorker = (sent: ForceSyncResponse[]) =>
  ({
    process: { pid: 4242 },
    send: (msg: ForceSyncResponse) => sent.push(msg),
  }) as unknown as Worker;

const syncServiceStub = (partialCalls: number[]) =>
  ({
    updateAll: async () => undefined,
    updatePartial: async (threadId: number) => {
      partialCalls.push(threadId);
    },
  }) as CreateSyncServiceReturn;

const request = (id: string, threadId: number) => ({
  type: "force_sync",
  id,
  threadId,
}) as const;

/** Flush pending microtasks (promise chains) without mocked timers. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("handleForceSyncMessage", () => {
  it("runs updatePartial and answers ok when the lock is free", async () => {
    const lock = createSyncLock();
    const sent: ForceSyncResponse[] = [];
    const partialCalls: number[] = [];

    handleForceSyncMessage(
      makeWorker(sent),
      request("id-1", 100),
      syncServiceStub(partialCalls),
      lock,
    );
    await flush();

    assert.deepEqual(partialCalls, [100]);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].ok, true);
    assert.equal(sent[0].id, "id-1");
  });

  it("answers busy when the lock stays held past the grace period", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const lock = createSyncLock();
      const sent: ForceSyncResponse[] = [];
      const partialCalls: number[] = [];

      let releaseHold!: () => void;
      const hold = new Promise<void>((resolve) => {
        releaseHold = resolve;
      });
      const held = lock(() => hold);

      handleForceSyncMessage(
        makeWorker(sent),
        request("id-2", 200),
        syncServiceStub(partialCalls),
        lock,
      );
      await flush();
      assert.equal(sent.length, 0, "must not answer while still queued");

      mock.timers.tick(FORCE_SYNC_LOCK_WAIT_MS);
      assert.equal(sent.length, 1);
      assert.equal(sent[0].ok, false);
      assert.equal(sent[0].busy, true);

      // Releasing the lock later must NOT trigger the skipped work.
      releaseHold();
      await held;
      await flush();
      assert.deepEqual(partialCalls, [], "queued task must be skipped after busy");
      assert.equal(sent.length, 1, "no second response after busy");
    } finally {
      mock.timers.reset();
    }
  });

  it("runs the queued task when the lock frees within the grace period", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const lock = createSyncLock();
      const sent: ForceSyncResponse[] = [];
      const partialCalls: number[] = [];

      let releaseHold!: () => void;
      const hold = new Promise<void>((resolve) => {
        releaseHold = resolve;
      });
      const held = lock(() => hold);

      handleForceSyncMessage(
        makeWorker(sent),
        request("id-3", 300),
        syncServiceStub(partialCalls),
        lock,
      );
      await flush();

      releaseHold();
      await held;
      await flush();

      assert.deepEqual(partialCalls, [300]);
      assert.equal(sent.length, 1);
      assert.equal(sent[0].ok, true);

      // The cleared timer must not fire a late busy.
      mock.timers.tick(FORCE_SYNC_LOCK_WAIT_MS * 2);
      assert.equal(sent.length, 1);
    } finally {
      mock.timers.reset();
    }
  });

  it("answers with the error when sync is unavailable", async () => {
    const lock = createSyncLock();
    const sent: ForceSyncResponse[] = [];

    handleForceSyncMessage(makeWorker(sent), request("id-4", 400), undefined, lock);
    await flush();

    assert.equal(sent.length, 1);
    assert.equal(sent[0].ok, false);
    assert.equal(sent[0].busy, undefined);
    assert.match(String(sent[0].error), /sync is not available/);
  });

  it("ignores messages that are not force_sync requests", async () => {
    const lock = createSyncLock();
    const sent: ForceSyncResponse[] = [];

    handleForceSyncMessage(makeWorker(sent), { type: "other" }, undefined, lock);
    handleForceSyncMessage(makeWorker(sent), null, undefined, lock);
    await flush();

    assert.equal(sent.length, 0);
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
