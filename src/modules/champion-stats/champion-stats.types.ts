import type { GameStats } from "../matches/played-games";
import type { QueueFilter } from "../matches/matches.types";

export interface ChampionStats extends GameStats {
  championId: number;
  championName: string;
}

export interface ChampionStatsList {
  queue: Exclude<QueueFilter, "all">;
  /** Matches the stats were computed from (remakes excluded). */
  games: number;
  champions: ChampionStats[];
  updatedAt: Date;
}
