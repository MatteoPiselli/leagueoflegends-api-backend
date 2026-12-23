import { getStatsMatches } from "../matches/matches.service";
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
 * Stats over the last 20 matches of a queue, or the last 40 of Solo/Duo, Flex and Normal together
 * with "all": uses the match list.
 */
export async function getChampionStats(puuid: string, queue: ChampionStatsList["queue"]): Promise<ChampionStatsList> {
  const { matches, updatedAt } = await getStatsMatches(puuid, queue);
  return { queue, ...computeChampionStats(puuid, matches), updatedAt };
}
