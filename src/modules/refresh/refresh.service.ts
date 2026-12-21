import { getMasteries } from "../masteries/masteries.service";
import { getMatches } from "../matches/matches.service";
import { getRanked } from "../ranked/ranked.service";
import { getByPuuid } from "../summoner/summoner.service";

/**
 * « Mettre à jour »: every cache of the player counts as fresh for 2 min only.
 * Pressing again within 2 min serves the same data without calling Riot,
 * which is the per-player minimum delay.
 */
export const REFRESH_MIN_MS = 2 * 60 * 1000;

/** Refreshes profile, ranked, masteries and the four match lists; returns what the header shows. */
export async function refreshPlayer(puuid: string, now = Date.now()) {
  // Summoner first: an unknown PUUID stops here with one Riot call.
  const summoner = await getByPuuid(puuid, now, REFRESH_MIN_MS);
  const [ranked, masteries] = await Promise.all([
    getRanked(puuid, now, REFRESH_MIN_MS),
    getMasteries(puuid, now, REFRESH_MIN_MS),
    // "all" first: it holds the newest matches, so the queue lists then find
    // their details stored instead of fetching the same match in parallel.
    getMatches(puuid, "all", now, REFRESH_MIN_MS).then(() =>
      Promise.all((["solo", "flex", "normal"] as const).map((queue) => getMatches(puuid, queue, now, REFRESH_MIN_MS))),
    ),
  ]);
  return { summoner, ranked, masteries };
}
