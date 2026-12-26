import type { RequestHandler } from "express";
import { AppError } from "../lib/errors";
import { ownerUserId } from "../lib/owner";
import { USER_ID_HEADER } from "./rate-limit";

/**
 * Admin routes: Next forwards the signed-in user as `discord:<id>`; only the
 * owner gets through. Runs after internalAuth, so the header comes from Next.
 */
export const requireOwner: RequestHandler = (req, _res, next) => {
  if (req.get(USER_ID_HEADER) !== ownerUserId()) {
    throw new AppError(403, "FORBIDDEN", "Owner only");
  }
  next();
};
