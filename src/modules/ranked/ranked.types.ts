/** Riot league-v4 `/entries/by-puuid`, one per queue the player is placed in. */
export interface RiotLeagueEntry {
  queueType: string;
  tier: string;
  rank: string;
  leaguePoints: number;
  wins: number;
  losses: number;
  hotStreak: boolean;
}

export const QUEUES = { RANKED_SOLO_5x5: "solo", RANKED_FLEX_SR: "flex" } as const;
export type Queue = (typeof QUEUES)[keyof typeof QUEUES];

export interface RankedEntry {
  queue: Queue;
  tier: string;
  /** "I" to "IV"; Master, Grandmaster and Challenger have a single division "I". */
  division: string;
  lp: number;
  wins: number;
  losses: number;
  hotStreak: boolean;
}

/** What the API returns: `null` for a queue the player is not placed in. */
export interface Ranked {
  solo: RankedEntry | null;
  flex: RankedEntry | null;
  updatedAt: Date;
}
