/** A Riot rate-limit window: at most `limit` requests per `windowMs`. */
export interface RateWindow {
  limit: number;
  windowMs: number;
}

/**
 * Application limits of a personal Riot key. Riot counts them separately for
 * each routing host (euw1, europe).
 */
export const PERSONAL_KEY_WINDOWS: readonly RateWindow[] = [
  { limit: 20, windowMs: 1_000 },
  { limit: 100, windowMs: 120_000 },
];

/**
 * Sliding-window scheduler for one routing host, in memory (one per Vercel
 * instance). `reserve()` books the next free slot and returns how long the
 * caller must wait before sending; it never books past `maxWaitMs`.
 */
export class RateLimiter {
  private readonly sent: number[] = [];
  private blockedUntil = 0;
  private readonly longestMs: number;

  constructor(
    private readonly windows: readonly RateWindow[],
    private readonly now: () => number = Date.now,
  ) {
    this.longestMs = Math.max(...windows.map((w) => w.windowMs));
  }

  /**
   * Books a slot. Returns the delay before the request may go out, or
   * `undefined` when the slot is further away than `maxWaitMs` (nothing is
   * booked then).
   */
  reserve(maxWaitMs: number): number | undefined {
    const now = this.now();
    while (this.sent.length > 0 && this.sent[0]! <= now - this.longestMs) this.sent.shift();

    // Slots are handed out in order, so every booked request is at or before `at`.
    let at = Math.max(now, this.blockedUntil, this.sent.at(-1) ?? 0);
    // Moving `at` for one window can fill another: repeat until every window fits.
    let moved = true;
    while (moved) {
      moved = false;
      for (const { limit, windowMs } of this.windows) {
        // Requests counted in the window that ends at `at`.
        const inWindow = this.sent.filter((t) => t > at - windowMs);
        if (inWindow.length >= limit) {
          // Wait until the oldest request that keeps us at the limit leaves the window.
          at = inWindow[inWindow.length - limit]! + windowMs;
          moved = true;
        }
      }
    }
    const wait = at - now;
    if (wait > maxWaitMs) return undefined;
    this.sent.push(at);
    return wait;
  }

  /** Riot answered 429: send nothing before `retryAfterMs` has passed. */
  block(retryAfterMs: number): void {
    this.blockedUntil = Math.max(this.blockedUntil, this.now() + retryAfterMs);
  }
}
