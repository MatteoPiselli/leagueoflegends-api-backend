/** Riot champion-mastery-v4 `/champion-masteries/by-puuid/{puuid}/top`. */
export interface RiotMastery {
  championId: number;
  championLevel: number;
  championPoints: number;
  lastPlayTime: number;
}

export interface Mastery {
  championId: number;
  level: number;
  points: number;
  lastPlayedAt: Date;
}

/** What the API returns: the player's 3 best champions, best first. */
export interface Masteries {
  champions: Mastery[];
  updatedAt: Date;
}
