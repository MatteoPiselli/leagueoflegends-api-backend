import { z } from "zod";
import { QUEUES } from "../matches/matches.types";

/** Same filters as the match list; Solo/Duo when none is given. */
export const championStatsQuery = z.object({
  queue: z.enum(["all", ...QUEUES]).default("solo"),
});
