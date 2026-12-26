import { setTimeout as sleep } from "node:timers/promises";
import { getEnv } from "../../config/env";
import { AppError } from "../errors";
import { PERSONAL_KEY_WINDOWS, RateLimiter } from "./rate-limiter";

/** EUW only: platform routing for summoner, league and mastery data, regional routing for account and match data. */
export const RIOT_HOSTS = {
  platform: "https://euw1.api.riotgames.com",
  regional: "https://europe.api.riotgames.com",
} as const;
export type RiotRouting = keyof typeof RIOT_HOSTS;

/** Builds a path whose interpolated values are URL-encoded (Riot IDs contain spaces, `#`, accents). */
export function riotPath(strings: TemplateStringsArray, ...values: (string | number)[]): string {
  return strings.reduce((path, part, i) => path + part + (i < values.length ? encodeURIComponent(String(values[i])) : ""), "");
}

/** Riot answered 404: the caller decides what that means (unknown player, no ranked data...). */
export class RiotNotFoundError extends Error {
  constructor() {
    super("Riot resource not found");
    this.name = "RiotNotFoundError";
  }
}

/** Turns Riot's 404 into the caller's own error (unknown player...); other errors pass through. */
export async function orNotFound<T>(request: Promise<T>, notFound: () => Error): Promise<T> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof RiotNotFoundError) throw notFound();
    throw error;
  }
}

export interface RiotClientOptions {
  apiKey?: () => string;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<unknown>;
  /** Longest wait in the local queue before giving up. */
  maxQueueWaitMs?: number;
  /** Longest Retry-After worth waiting for after a 429. */
  maxRetryAfterMs?: number;
  timeoutMs?: number;
}

const busy = (retryAfterMs: number) =>
  new AppError(503, "RIOT_RATE_LIMITED", "Riot API is busy, try again later", {
    retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
  });

/**
 * Only door to the Riot API. Sends the key in the `X-Riot-Token` header
 * (never in the URL), keeps each host under the personal-key limits, and
 * turns Riot failures into AppErrors that reveal nothing about Riot.
 */
export class RiotClient {
  private readonly limiters: Record<RiotRouting, RateLimiter>;
  private readonly apiKey: () => string;
  private readonly fetch: typeof fetch;
  private readonly sleep: (ms: number) => Promise<unknown>;
  private readonly maxQueueWaitMs: number;
  private readonly maxRetryAfterMs: number;
  private readonly timeoutMs: number;

  constructor(options: RiotClientOptions = {}) {
    const now = options.now ?? Date.now;
    this.limiters = {
      platform: new RateLimiter(PERSONAL_KEY_WINDOWS, now),
      regional: new RateLimiter(PERSONAL_KEY_WINDOWS, now),
    };
    this.apiKey = options.apiKey ?? (() => getEnv().RIOT_API_KEY);
    this.fetch = options.fetch ?? fetch;
    this.sleep = options.sleep ?? sleep;
    this.maxQueueWaitMs = options.maxQueueWaitMs ?? 10_000;
    this.maxRetryAfterMs = options.maxRetryAfterMs ?? 5_000;
    this.timeoutMs = options.timeoutMs ?? 8_000;
  }

  /**
   * GET a Riot endpoint. `path` must come from `riotPath` so user input is
   * encoded. Throws RiotNotFoundError on 404 and AppError on anything else.
   */
  async get<T>(routing: RiotRouting, path: string): Promise<T> {
    const limiter = this.limiters[routing];
    // One retry: after a short 429, or after a 5xx.
    for (let attempt = 0; ; attempt++) {
      const wait = limiter.reserve(this.maxQueueWaitMs);
      if (wait === undefined) throw busy(this.maxQueueWaitMs);
      if (wait > 0) await this.sleep(wait);

      const response = await this.send(`${RIOT_HOSTS[routing]}${path}`);
      if (response.ok) return (await response.json()) as T;
      if (response.status === 404) throw new RiotNotFoundError();

      if (response.status === 429) {
        const retryAfterMs = Number(response.headers.get("retry-after")) * 1000 || 1000;
        // Only an application-wide 429 means our key is out of budget on this host;
        // a "method" or "service" 429 concerns one endpoint, so other calls keep going.
        const type = response.headers.get("x-rate-limit-type");
        if (type === null || type === "application") limiter.block(retryAfterMs);
        if (attempt === 0 && retryAfterMs <= this.maxRetryAfterMs) continue;
        throw busy(retryAfterMs);
      }
      if (response.status >= 500 && attempt === 0) continue;

      // Riot answers 401/403 when it refuses the key: missing, invalid or expired.
      const keyRefused = response.status === 401 || response.status === 403;
      console.error(
        `Riot API error ${response.status} on ${routing}${keyRefused ? ": RIOT_API_KEY is missing, invalid or expired" : ""}`,
      );
      throw new AppError(502, "RIOT_UNAVAILABLE", "Riot API is unavailable");
    }
  }

  private async send(url: string): Promise<Response> {
    try {
      return await this.fetch(url, {
        headers: { "X-Riot-Token": this.apiKey(), Accept: "application/json" },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      // AbortSignal.timeout rejects with a DOMException named "TimeoutError".
      if ((error as { name?: unknown } | null)?.name === "TimeoutError") {
        throw new AppError(504, "RIOT_TIMEOUT", "Riot API did not answer in time");
      }
      throw new AppError(502, "RIOT_UNAVAILABLE", "Riot API is unavailable");
    }
  }
}

/** Shared client: one queue per Vercel instance. */
export const riot = new RiotClient();
