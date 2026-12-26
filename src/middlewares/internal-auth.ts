import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { getEnv } from "../config/env";
import { AppError } from "../lib/errors";

export const INTERNAL_TOKEN_HEADER = "X-Internal-Token";

// Hashing first gives both sides the same length, which timingSafeEqual
// requires, without leaking the token length through an early return.
const digest = (value: string) => createHash("sha256").update(value).digest();
let expected: Buffer | undefined;

/** Only the Next server knows the shared secret; anything else gets a 401. */
export const internalAuth: RequestHandler = (req, _res, next) => {
  const token = req.get(INTERNAL_TOKEN_HEADER);
  expected ??= digest(getEnv().INTERNAL_API_TOKEN);
  if (!token || !timingSafeEqual(digest(token), expected)) {
    throw new AppError(401, "UNAUTHORIZED", "Missing or invalid internal token");
  }
  next();
};
