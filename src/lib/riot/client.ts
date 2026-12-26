import { setTimeout as sleep } from "node:timers/promises";
import type { z } from "zod";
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

/** Riot answered 200 with something we cannot read: not JSON, or a field missing or of another type. */
export class RiotBadResponseError extends AppError {
  constructor() {
    super(502, "RIOT_BAD_RESPONSE", "Unexpected answer from the Riot API");
    this.name = "RiotBadResponseError";
  }
}

function unreadable(what: string): RiotBadResponseError {
  console.error(`Riot API answer unreadable: ${what}`);
  return new RiotBadResponseError();
}

/** Fields named in the log for one unreadable answer: a renamed field is wrong for all ten players. */
const MAX_LOGGED_FIELDS = 5;

/** Riot's answer as `schema` describes it, other fields dropped. The log names the wrong fields, never their values. */
export function readAnswer<S extends z.ZodType>(schema: S, answer: unknown): z.output<S> {
  const result = schema.safeParse(answer);
  if (result.success) return result.data;
  const fields = result.error.issues.slice(0, MAX_LOGGED_FIELDS).map((issue) => issue.path.join(".") || "(root)");
  throw unreadable(fields.join(", "));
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

const nameOf = (error: unknown) => (error as { name?: unknown } | null)?.name;

/** What a call that never got its full answer becomes. */
function transportError(error: unknown): AppError {
  // AbortSignal.timeout rejects with a DOMException named "TimeoutError".
  return nameOf(error) === "TimeoutError"
    ? new AppError(504, "RIOT_TIMEOUT", "Riot API did not answer in time")
    : new AppError(502, "RIOT_UNAVAILABLE", "Riot API is unavailable");
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    if (nameOf(error) === "SyntaxError") throw unreadable("not JSON");
    // The connection broke, or time ran out, while the body was read.
    throw transportError(error);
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
   * encoded, and `schema` describes the answer. Throws RiotNotFoundError on 404 and AppError on
   * anything else, an answer that does not fit `schema` included.
   */
  async get<S extends z.ZodType>(routing: RiotRouting, path: string, schema: S): Promise<z.output<S>> {
    const limiter = this.limiters[routing];
    // One retry: after a short 429, or after a 5xx.
    for (let attempt = 0; ; attempt++) {
      const wait = limiter.reserve(this.maxQueueWaitMs);
      if (wait === undefined) throw busy(this.maxQueueWaitMs);
      if (wait > 0) await this.sleep(wait);

      const response = await this.send(`${RIOT_HOSTS[routing]}${path}`);
      if (response.ok) return readAnswer(schema, await readJson(response));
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
      throw transportError(error);
    }
  }
}

/** Shared client: one queue per Vercel instance. */
export const riot = new RiotClient();
