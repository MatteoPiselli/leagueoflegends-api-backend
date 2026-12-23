import { ALL_QUEUES_LIST_SIZE, getMatches, MATCH_LIST_CACHE_MS, MATCH_LIST_SIZE } from "../matches/matches.service";
import type { Match } from "../matches/matches.types";
import { gameStats, groupBy, playedGames } from "../matches/played-games";
import type { ChampionStats, ChampionStatsList } from "./champion-stats.types";

/** Per-champion stats of `puuid`, most played first (then best winrate). Remakes are left out. */
export function computeChampionStats(puuid: string, matches: Match[]): { games: number; champions: ChampionStats[] } {
  const games = playedGames(puuid, matches);
  const champions = [...groupBy(games, (g) => g.me.championId)].map(([championId, group]) => ({
    championId,
    championName: group[0]!.me.championName,
    ...gameStats(group),
  }));
  champions.sort((a, b) => b.games - a.games || b.winrate - a.winrate);
  return { games: games.length, champions };
}

/**
 * Stats over the last 20 matches of a queue, or the last 40 of all of them: uses the match list.
 * With "all", the 20 older matches are the only ones the other views have not already loaded.
 */
export async function getChampionStats(puuid: string, queue: ChampionStatsList["queue"]): Promise<ChampionStatsList> {
  const size = queue === "all" ? ALL_QUEUES_LIST_SIZE : MATCH_LIST_SIZE;
  const { matches, updatedAt } = await getMatches(puuid, queue, Date.now(), MATCH_LIST_CACHE_MS, size);
  return { queue, ...computeChampionStats(puuid, matches), updatedAt };
}
