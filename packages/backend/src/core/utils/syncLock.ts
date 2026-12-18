/**
 * Serializes async work: every task runs only after the previous one
 * settles (promise chain). Used to keep the sync loop and force_sync
 * requests in the sync process from writing to SQLite concurrently.
 */
export type SyncLock = <T>(fn: () => Promise<T>) => Promise<T>;

export const createSyncLock = (): SyncLock => {
  let tail: Promise<void> = Promise.resolve();

  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
};
