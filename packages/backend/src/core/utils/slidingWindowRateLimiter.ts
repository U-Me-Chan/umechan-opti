/**
 * In-process sliding-window rate limiter keyed by client identity (usually IP).
 * Process-local by design: this stack runs a single API process.
 */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly maxAttempts: number,
    private readonly windowMs: number,
  ) {}

  /** Records the attempt and reports whether it is allowed. */
  tryConsume(identity: string, now: number = Date.now()): boolean {
    const history = (this.hits.get(identity) ?? []).filter((ts) => now - ts < this.windowMs);
    if (history.length >= this.maxAttempts) return false;
    this.hits.set(identity, [...history, now]);
    return true;
  }
}
