import type { ErrorRequestHandler } from "express";
import { AppError } from "../lib/errors";

/** body-parser (express.json) errors, keyed by their `type`. */
const BODY_PARSER_ERRORS: Record<string, AppError> = {
  "entity.parse.failed": new AppError(400, "INVALID_JSON", "Malformed JSON body"),
  "entity.too.large": new AppError(413, "PAYLOAD_TOO_LARGE", "Request body too large"),
};

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const { status, type } = (error ?? {}) as { status?: unknown; type?: unknown };
  if (typeof type === "string" && typeof status === "number") {
    const known = BODY_PARSER_ERRORS[type];
    if (known) return known;
    if (status >= 400 && status < 500) return new AppError(status, "BAD_REQUEST", "Bad request");
  }
  return new AppError(500, "INTERNAL_ERROR", "Internal server error");
}

/**
 * Last middleware: every error becomes `{ error: { code, message, details? } }`.
 * Only AppError messages reach the client; anything unexpected is logged and
 * answered with a generic 500.
 */
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, code, message, details } = toAppError(error);
  if (status >= 500) console.error(error);
  // JSON.stringify drops `details` when it is undefined.
  res.status(status).json({ error: { code, message, details } });
};
