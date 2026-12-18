const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 10;

/**
 * Sliding-window rate limiter for chat identify attempts, keyed by client
 * IP. Semantics pinned by chat.rateLimit.test.ts: 10 attempts per identity
 * per 60s window, then 429. The window is per ChatService instance.
 */
export class IdentifyRateLimiter {
  private readonly hits = new Map<string, number[]>();

  /** Records the attempt and reports whether it is allowed. */
  tryConsume(identity: string, now: number = Date.now()): boolean {
    const history = (this.hits.get(identity) ?? []).filter((ts) => now - ts < WINDOW_MS);
    if (history.length >= MAX_ATTEMPTS) return false;
    this.hits.set(identity, [...history, now]);
    return true;
  }
}
