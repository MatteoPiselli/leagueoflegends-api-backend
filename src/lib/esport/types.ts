/** Leagues shown on the home page, by lolesports slug. */
export const LEAGUES = ["lec", "lcs", "lck", "lpl", "lcp", "worlds", "msi", "first_stand", "ewc"] as const;
export type League = (typeof LEAGUES)[number];

export type EsportSource = "lolesports" | "leaguepedia";

export interface EsportTeam {
  name: string;
  code: string | null;
  image: string | null;
  /** Games won in the series, once it has started. */
  gameWins: number | null;
  outcome: "win" | "loss" | null;
}

export interface EsportEvent {
  id: string;
  league: League;
  /** ISO 8601, UTC. */
  startTime: string;
  state: "unstarted" | "inProgress" | "completed";
  /** "Semaine 3", "Finale"... as the source names it. */
  blockName: string | null;
  bestOf: number | null;
  teams: [EsportTeam, EsportTeam];
}

export interface StandingRow {
  rank: number;
  name: string;
  code: string | null;
  image: string | null;
  wins: number;
  losses: number;
}

export interface Standings {
  tournament: string;
  stage: string;
  rows: StandingRow[];
}
