import { z } from "zod";
import { MATCH_LIST_MAX, MATCH_LIST_SIZE } from "./matches.service";
import { QUEUES } from "./matches.types";

const queue = z.enum(["all", ...QUEUES]).default("all");

/** Views computed from a fixed number of matches only take the queue. */
export const queueQuery = z.object({ queue });

export const matchListQuery = z.object({
  queue,
  /** How many of the last matches to list. */
  count: z.coerce.number().int().min(1).max(MATCH_LIST_MAX).default(MATCH_LIST_SIZE),
});

/** EUW match IDs look like `EUW1_7212345678`. */
export const matchIdParams = z.object({
  matchId: z.string().regex(/^EUW1_\d{1,15}$/, "Invalid match ID"),
});
