import { getMatches } from "../matches/matches.service";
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

/** Stats over the last 20 matches of a queue, or of all of them: uses the match list, no extra Riot call. */
export async function getChampionStats(puuid: string, queue: ChampionStatsList["queue"]): Promise<ChampionStatsList> {
  const { matches, updatedAt } = await getMatches(puuid, queue);
  return { queue, ...computeChampionStats(puuid, matches), updatedAt };
}
