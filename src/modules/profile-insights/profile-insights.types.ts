import type { QueueFilter } from "../matches/matches.types";
import type { GameStats } from "../matches/played-games";

export interface Streak {
  result: "win" | "loss";
  count: number;
}

export interface RoleStats extends GameStats {
  /** TOP, JUNGLE, MIDDLE, BOTTOM or UTILITY. */
  role: string;
}

/** A teammate met in several of the player's games. */
export interface Teammate {
  puuid: string;
  gameName: string;
  tagLine: string;
  /** From the newest shared match that carries one; `null` when none does. */
  profileIconId: number | null;
  games: number;
  wins: number;
  winrate: number;
}

/** The player's games of one day (Europe/Paris), newest day first. */
export interface DayRecord {
  /** YYYY-MM-DD */
  date: string;
  wins: number;
  losses: number;
  matchIds: string[];
}

/** The views computed from the matches. */
export interface InsightsBody {
  summary: GameStats & { streak: Streak | null };
  byRole: RoleStats[];
  playedWith: Teammate[];
  byDay: DayRecord[];
}

export interface ProfileInsights extends InsightsBody {
  queue: QueueFilter;
  updatedAt: Date;
}
