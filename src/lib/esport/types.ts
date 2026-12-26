/** Leagues shown on the home page. */
export const LEAGUES = ["lec", "lcs", "lck", "lpl", "lcp", "worlds", "msi", "first_stand", "ewc"] as const;
export type League = (typeof LEAGUES)[number];

export interface EsportTeam {
  name: string;
  code: string | null;
  image: string | null;
  /** Games won in the series, once it has a score. */
  gameWins: number | null;
  outcome: "win" | "loss" | null;
}

export interface EsportEvent {
  id: string;
  league: League;
  /** ISO 8601, UTC. */
  startTime: string;
  /** Leaguepedia does not tell a match being played from one whose result is not written yet. */
  state: "unstarted" | "completed";
  /** "Week 3", "Finals"... as the source names it. */
  blockName: string | null;
  bestOf: number | null;
  teams: [EsportTeam, EsportTeam];
}
