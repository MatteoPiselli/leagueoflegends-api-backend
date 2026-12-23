import { z } from "zod";
import { QUEUE_IDS } from "../matches/matches.types";

/** Same filters as the match list; Solo/Duo when none is given. */
export const championStatsQuery = z.object({
  queue: z.enum(["all", ...(Object.keys(QUEUE_IDS) as (keyof typeof QUEUE_IDS)[])]).default("solo"),
});
