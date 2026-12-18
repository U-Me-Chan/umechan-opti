/**
 * Counts HTTP requests for the /metrics gauge. Mirrors the original
 * module-level counter: the onRequest hook skips /metrics itself, and
 * reading the gauge resets it (count since last scrape).
 */
export class MetricsService {
  private requests = 0;

  count(): void {
    this.requests += 1;
  }

  /** Returns the current count and resets it. */
  readAndReset(): number {
    const value = this.requests;
    this.requests = 0;
    return value;
  }
}
