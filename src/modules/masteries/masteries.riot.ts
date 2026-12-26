import { z } from "zod";

const riotMastery = z.object({
  championId: z.number(),
  championLevel: z.number(),
  championPoints: z.number(),
  lastPlayTime: z.number(),
});
export type RiotMastery = z.infer<typeof riotMastery>;

/** Riot champion-mastery-v4 `/champion-masteries/by-puuid/{puuid}/top`. */
export const riotMasteries = z.array(riotMastery);
