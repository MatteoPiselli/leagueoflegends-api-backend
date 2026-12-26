import { isFresh } from "../../lib/cache";
import { playerNotFound } from "../../lib/errors";
import { orNotFound, riot, riotPath } from "../../lib/riot/client";
import * as repository from "./ranked.repository";
import { riotLeagueEntries, type RiotLeagueEntry } from "./ranked.riot";
import { type Queue, QUEUES, type Ranked, type RankedEntry } from "./ranked.types";

export const RANKED_CACHE_MS = 10 * 60 * 1000;

export function toEntries(riotEntries: RiotLeagueEntry[]): RankedEntry[] {
  return riotEntries.map((entry) => ({
    queue: QUEUES[entry.queueType],
    tier: entry.tier,
    division: entry.rank,
    lp: entry.leaguePoints,
    wins: entry.wins,
    losses: entry.losses,
    hotStreak: entry.hotStreak,
  }));
}

function toRanked({ entries, updatedAt }: repository.StoredRanked): Ranked {
  const byQueue = (queue: RankedEntry["queue"]) => entries.find((entry) => entry.queue === queue) ?? null;
  return { solo: byQueue("solo"), flex: byQueue("flex"), updatedAt };
}

/**
 * Ranked state from the database when it is less than 10 min old, otherwise
 * from Riot (`maxAgeMs` shortens the cache). Every Riot fetch also records an LP reading.
 */
export async function getRanked(puuid: string, now = Date.now(), maxAgeMs = RANKED_CACHE_MS): Promise<Ranked> {
  const cached = await repository.find(puuid);
  if (cached && isFresh(cached.updatedAt, maxAgeMs, now)) return toRanked(cached);

  const riotEntries = await orNotFound(
    riot.get("platform", riotPath`/lol/league/v4/entries/by-puuid/${puuid}`, riotLeagueEntries),
    () => playerNotFound(),
  );
  return toRanked(await repository.save(puuid, toEntries(riotEntries), new Date(now)));
}

/** LP readings of one queue since `from`, oldest first: the matches module derives from them the LP of a match, or of several together. */
export function getLpReadings(puuid: string, queue: Queue, from: Date) {
  return repository.findReadings(puuid, queue, from);
}
