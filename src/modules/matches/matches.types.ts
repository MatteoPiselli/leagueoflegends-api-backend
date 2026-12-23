/** Riot match-v5 `/matches/{matchId}`, only the fields we keep. */
export interface RiotMatch {
  metadata: { matchId: string };
  info: {
    gameCreation: number;
    gameDuration: number;
    gameEndTimestamp: number;
    gameVersion: string;
    queueId: number;
    teams: { teamId: number; win: boolean }[];
    participants: RiotParticipant[];
  };
}

export interface RiotParticipant {
  puuid: string;
  riotIdGameName: string;
  riotIdTagline: string;
  /** Profile icon of the player when the match was played. */
  profileIcon?: number;
  championId: number;
  championName: string;
  champLevel: number;
  teamId: number;
  teamPosition: string;
  win: boolean;
  gameEndedInEarlySurrender: boolean;
  kills: number;
  deaths: number;
  assists: number;
  totalMinionsKilled: number;
  neutralMinionsKilled: number;
  goldEarned: number;
  totalDamageDealtToChampions: number;
  visionScore: number;
  item0: number;
  item1: number;
  item2: number;
  item3: number;
  item4: number;
  item5: number;
  item6: number;
  summoner1Id: number;
  summoner2Id: number;
  perks: { styles: { style: number; selections: { perk: number }[] }[] };
}

export interface Participant {
  puuid: string;
  gameName: string;
  tagLine: string;
  /** Icon the player wore in this match; `null` for a match stored before it was kept. */
  profileIconId: number | null;
  championId: number;
  championName: string;
  champLevel: number;
  teamId: number;
  /** TOP, JUNGLE, MIDDLE, BOTTOM, UTILITY, or "" when Riot gives none. */
  position: string;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  /** Lane minions plus jungle monsters. */
  cs: number;
  gold: number;
  damageToChampions: number;
  visionScore: number;
  /** item0 to item6; 0 is an empty slot. */
  items: number[];
  summonerSpells: [number, number];
  keystone: number;
  secondaryStyle: number;
}

/** Tier and division of a player as Riot names them: `GOLD`, `I`. */
export interface MatchRank {
  tier: string;
  division: string;
}

/** A finished match as stored and returned: it never changes again, apart from the ranks added once. */
export interface Match {
  matchId: string;
  queueId: number;
  gameVersion: string;
  startedAt: Date;
  endedAt: Date;
  durationSeconds: number;
  /** Ended by an early surrender (remake): no win or loss counted. */
  remake: boolean;
  participants: Participant[];
  /**
   * Rank of each participant, in the same order, read the first time the match detail was opened:
   * Riot does not tell the rank a player had during a match. `null` for a player without a rank in
   * the queue read. Absent until then.
   */
  ranks?: (MatchRank | null)[];
  /** When the ranks were read. */
  ranksAt?: Date;
}

/** What the ranks route answers. */
export interface MatchRanks {
  ranks: (MatchRank | null)[];
  recordedAt: Date;
}

/** The queues the app counts, with their Riot IDs. */
export const QUEUE_IDS = { solo: 420, flex: 440, normal: 400 } as const;
export type Queue = keyof typeof QUEUE_IDS;
export const QUEUES = Object.keys(QUEUE_IDS) as Queue[];
/** Queue filter of the match list: one queue, or "all" for these three together and no other mode. */
export type QueueFilter = Queue | "all";

/** Matches of one queue that two consecutive LP readings enclose, with the LP they moved together. */
export interface LpGroup {
  /** Oldest first. */
  matchIds: string[];
  lpChange: number;
}

/** A match in a player's list, with the LP it gave when it alone stands between two LP readings. */
export interface MatchListItem extends Match {
  lpChange?: number;
}

export interface MatchList {
  matches: MatchListItem[];
  /** LP moved by groups of listed matches, a single match included (see lp-change.ts). */
  lpGroups: LpGroup[];
  /** Older matches exist that a longer list would show. */
  hasMore: boolean;
  updatedAt: Date;
}
