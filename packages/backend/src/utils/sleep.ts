export const sleep = (timeToSleep: number) => new Promise((res) => setTimeout(res, timeToSleep));

/**
 * Sleeps for `ms` but wakes up early when `stopped()` returns true.
 * Used for interruptible sync-loop waits during graceful shutdown.
 */
export const sleepUntil = async (ms: number, stopped: () => boolean) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (stopped()) return;
    await sleep(Math.min(250, deadline - Date.now()));
  }
};
