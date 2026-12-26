import { z } from "zod";

/** Riot match-v5 `/matches/by-puuid/{puuid}/ids`. */
export const riotMatchIds = z.array(z.string());

const riotParticipant = z.object({
  puuid: z.string(),
  riotIdGameName: z.string(),
  riotIdTagline: z.string(),
  /** Profile icon of the player when the match was played. An extra: a wrong one never costs the match. */
  profileIcon: z.int().optional().catch(undefined),
  championId: z.number(),
  championName: z.string(),
  champLevel: z.number(),
  teamId: z.number(),
  teamPosition: z.string(),
  win: z.boolean(),
  gameEndedInEarlySurrender: z.boolean(),
  kills: z.number(),
  deaths: z.number(),
  assists: z.number(),
  totalMinionsKilled: z.number(),
  neutralMinionsKilled: z.number(),
  goldEarned: z.number(),
  totalDamageDealtToChampions: z.number(),
  visionScore: z.number(),
  item0: z.number(),
  item1: z.number(),
  item2: z.number(),
  item3: z.number(),
  item4: z.number(),
  item5: z.number(),
  item6: z.number(),
  summoner1Id: z.number(),
  summoner2Id: z.number(),
  perks: z.object({
    styles: z.array(z.object({ style: z.number(), selections: z.array(z.object({ perk: z.number() })) })),
  }),
});
export type RiotParticipant = z.infer<typeof riotParticipant>;

/** Riot match-v5 `/matches/{matchId}`, only the fields we keep. */
export const riotMatch = z.object({
  metadata: z.object({ matchId: z.string() }),
  info: z.object({
    gameCreation: z.number(),
    gameDuration: z.number(),
    gameEndTimestamp: z.number(),
    gameVersion: z.string(),
    queueId: z.number(),
    participants: z.array(riotParticipant).min(1),
  }),
});
export type RiotMatch = z.infer<typeof riotMatch>;
