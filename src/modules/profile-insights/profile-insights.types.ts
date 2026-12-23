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

/** A teammate met in several of the player's games, with the record of those games. */
export interface SharedGames {
  puuid: string;
  gameName: string;
  tagLine: string;
  games: number;
  wins: number;
  winrate: number;
}

export interface Teammate extends SharedGames {
  /** From the teammate's newest stored match that carries one, whatever the queue; `null` when none does. */
  profileIconId: number | null;
}

/** The player's games of one day (Europe/Paris), newest day first. */
export interface DayRecord {
  /** YYYY-MM-DD */
  date: string;
  wins: number;
  losses: number;
  matchIds: string[];
}

/** The views computed from the matches alone. */
export interface InsightsBody {
  summary: GameStats & { streak: Streak | null };
  byRole: RoleStats[];
  playedWith: SharedGames[];
  /** Games `playedWith` was counted on: up to 40 with the "all" filter, up to 20 otherwise. */
  playedWithGames: number;
  byDay: DayRecord[];
}

export interface ProfileInsights extends Omit<InsightsBody, "playedWith"> {
  queue: QueueFilter;
  playedWith: Teammate[];
  updatedAt: Date;
}
