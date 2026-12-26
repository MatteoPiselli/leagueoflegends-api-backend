import type { Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { AppError } from "../lib/errors";

/** Identity of the signed-in user, forwarded by the Next server. */
export const USER_ID_HEADER = "X-User-Id";
const USER_ID = /^[\w:.@+-]{1,256}$/;

/** Per user when Next forwards one, otherwise per IP (IPv6 grouped by /56). */
export function callerKey(req: Request): string {
  const user = req.get(USER_ID_HEADER);
  if (user && USER_ID.test(user)) return `user:${user}`;
  return `ip:${ipKeyGenerator(req.ip ?? "unknown")}`;
}

export interface Limits {
  /** Requests per minute for one caller. */
  perCaller: number;
  /** Requests per minute for the whole instance: still holds if the internal token leaks. */
  global: number;
}

export const DEFAULT_LIMITS: Limits = { perCaller: 60, global: 300 };

/**
 * In-memory counters, so the limit applies per Vercel instance. That is a
 * safety net: the Riot budget itself is enforced by the Riot client.
 */
export function rateLimits(limits: Limits = DEFAULT_LIMITS) {
  const common = {
    windowMs: 60_000,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: () => {
      throw new AppError(429, "RATE_LIMITED", "Too many requests, try again later");
    },
  } as const;
  return [
    rateLimit({ ...common, limit: limits.global, keyGenerator: () => "global" }),
    rateLimit({ ...common, limit: limits.perCaller, keyGenerator: callerKey }),
  ];
}
