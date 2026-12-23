import { SlidingWindowRateLimiter } from "@/core/utils/slidingWindowRateLimiter";

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 10;

/**
 * Sliding-window rate limiter for chat identify attempts, keyed by client
 * IP. Semantics pinned by chat.rateLimit.test.ts: 10 attempts per identity
 * per 60s window, then 429.
 */
export class IdentifyRateLimiter extends SlidingWindowRateLimiter {
  constructor() {
    super(MAX_ATTEMPTS, WINDOW_MS);
  }
}
