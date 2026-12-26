import { z } from "zod";
import { QUEUES } from "./ranked.types";

const QUEUE_TYPES = Object.keys(QUEUES) as (keyof typeof QUEUES)[];

const riotLeagueEntry = z.object({
  queueType: z.enum(QUEUE_TYPES),
  tier: z.string(),
  rank: z.string(),
  leaguePoints: z.number(),
  wins: z.number(),
  losses: z.number(),
  hotStreak: z.boolean(),
});
export type RiotLeagueEntry = z.infer<typeof riotLeagueEntry>;

/**
 * Riot league-v4 `/entries/by-puuid`, one per queue the player is placed in. The queues we do not show
 * (Arena, TFT...) are left out before the entries are checked: theirs may look different.
 */
export const riotLeagueEntries = z
  .array(z.looseObject({ queueType: z.string() }))
  .transform((entries) => entries.filter(({ queueType }) => queueType in QUEUES))
  .pipe(z.array(riotLeagueEntry));
