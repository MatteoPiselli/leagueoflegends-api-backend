import { isFresh } from "../../lib/cache";
import { playerNotFound } from "../../lib/errors";
import { orNotFound, riot, riotPath } from "../../lib/riot/client";
import * as repository from "./masteries.repository";
import { riotMasteries, type RiotMastery } from "./masteries.riot";
import type { Masteries, Mastery } from "./masteries.types";

export const MASTERIES_CACHE_MS = 60 * 60 * 1000;
export const TOP_COUNT = 3;

export function toMastery(riotMastery: RiotMastery): Mastery {
  return {
    championId: riotMastery.championId,
    level: riotMastery.championLevel,
    points: riotMastery.championPoints,
    lastPlayedAt: new Date(riotMastery.lastPlayTime),
  };
}

/** Top 3 champions from the database when less than 1 h old (`maxAgeMs` shortens it), otherwise from Riot. */
export async function getMasteries(puuid: string, now = Date.now(), maxAgeMs = MASTERIES_CACHE_MS): Promise<Masteries> {
  const cached = await repository.find(puuid);
  if (cached && isFresh(cached.updatedAt, maxAgeMs, now)) return cached;

  const top = await orNotFound(
    riot.get(
      "platform",
      riotPath`/lol/champion-mastery/v4/champion-masteries/by-puuid/${puuid}/top?count=${TOP_COUNT}`,
      riotMasteries,
    ),
    () => playerNotFound(),
  );
  // Guard: never store more than the top 3, whatever Riot sends.
  return repository.save(puuid, top.slice(0, TOP_COUNT).map(toMastery));
}
