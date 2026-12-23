import { z } from "zod";
import { QUEUES } from "./matches.types";

export const matchListQuery = z.object({
  queue: z.enum(["all", ...QUEUES]).default("all"),
});

/** EUW match IDs look like `EUW1_7212345678`. */
export const matchIdParams = z.object({
  matchId: z.string().regex(/^EUW1_\d{1,15}$/, "Invalid match ID"),
});
