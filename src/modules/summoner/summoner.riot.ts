import { z } from "zod";

/** Riot account-v1 `/accounts/by-riot-id` and `/accounts/by-puuid`. */
export const riotAccount = z.object({
  puuid: z.string(),
  gameName: z.string(),
  tagLine: z.string(),
});
export type RiotAccount = z.infer<typeof riotAccount>;

/** Riot summoner-v4 `/summoners/by-puuid`, only the fields we keep. */
export const riotSummoner = z.object({
  profileIconId: z.number(),
  summonerLevel: z.number(),
});
export type RiotSummoner = z.infer<typeof riotSummoner>;
