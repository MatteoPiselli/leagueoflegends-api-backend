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
