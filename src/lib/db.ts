import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { getEnv } from "../config/env";

/**
 * Database of the rewrite; the old one, `summonerFinder`, is left untouched.
 * MongoDB refuses two names that differ only by case, hence the suffix.
 */
export const DB_NAME = "summonerfinder-v2";

// Filters on fields that are not in the schema are dropped instead of
// being sent to MongoDB.
mongoose.set("strictQuery", true);

let connecting: Promise<typeof mongoose> | undefined;

/**
 * Connects once per instance and reuses the connection across requests
 * (serverless pattern from the Mongoose docs). Concurrent callers share the
 * same promise; a failed attempt is forgotten so the next call retries.
 */
export function connectDb(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
    return Promise.resolve(mongoose);
  }
  connecting ??= mongoose
    .connect(getEnv().CONNECTION_STRING, {
      dbName: DB_NAME,
      // Fail fast instead of the 30 s default: a Vercel function has little time.
      serverSelectionTimeoutMS: 5000,
      // Each serverless instance keeps its own pool: keep it small for Atlas.
      maxPoolSize: 3,
    })
    .catch((error: unknown) => {
      connecting = undefined;
      throw error;
    });
  return connecting;
}

/** Makes sure the connection is up before any route that needs it. */
export const ensureDb: RequestHandler = async (_req, _res, next) => {
  await connectDb();
  next();
};
