import { isFresh } from "../../lib/cache";
import { AppError } from "../../lib/errors";
import * as leaguepedia from "../../lib/esport/leaguepedia";
import * as lolesports from "../../lib/esport/lolesports";
import type { EsportEvent, EsportSource, League, Standings } from "../../lib/esport/types";
import * as repository from "./esport.repository";

export const ESPORT_CACHE_MS = 15 * 60 * 1000;
export const LIVE_CACHE_MS = 60 * 1000;
const LEAGUE_IDS_CACHE_MS = 24 * 60 * 60 * 1000;
/** A live banner older than this is wrong more often than right: better hide it. */
const LIVE_STALE_LIMIT_MS = 15 * 60 * 1000;
export const LIST_SIZE = 10;

const unavailable = () => new AppError(503, "ESPORT_UNAVAILABLE", "Esport data is unavailable");

type Fetcher<T> = { source: EsportSource; fetch: () => Promise<T> };

/** Where an answer comes from, sent with every esport response. */
interface Meta {
  source: EsportSource;
  /** True when every source failed and the last good answer is served. */
  stale: boolean;
  updatedAt: Date;
}

interface Cached<T> {
  data: T;
  meta: Meta;
}

const fromEntry = <T>({ data, source, updatedAt }: repository.CacheEntry<T>, stale: boolean): Cached<T> => ({
  data,
  meta: { source, stale, updatedAt },
});

/**
 * Fresh cache, else each source in turn; if all fail, the last good answer
 * (no older than `staleLimitMs`), else ESPORT_UNAVAILABLE. With no fetcher
 * (lolesports-only data and no key), only the cache can answer.
 */
async function cached<T>(
  key: string,
  ttlMs: number,
  fetchers: Fetcher<T>[],
  { now = Date.now(), staleLimitMs = Infinity } = {},
): Promise<Cached<T>> {
  const entry = await repository.find<T>(key);
  if (entry && isFresh(entry.updatedAt, ttlMs, now)) return fromEntry(entry, false);

  for (const { source, fetch } of fetchers) {
    try {
      return fromEntry(await repository.save(key, source, await fetch()), false);
    } catch (error) {
      // Unofficial sources break: log and try the next one.
      console.error(`Esport source ${source} failed for ${key}: ${(error as Error).message}`);
    }
  }
  if (entry && isFresh(entry.updatedAt, staleLimitMs, now)) return fromEntry(entry, true);
  throw unavailable();
}

const withLolesports = <T>(fetch: () => Promise<T>): Fetcher<T>[] =>
  lolesports.isConfigured() ? [{ source: "lolesports", fetch }] : [];

async function leagueId(league: League): Promise<string> {
  const { data } = await cached("league-ids", LEAGUE_IDS_CACHE_MS, withLolesports(lolesports.getLeagueIds));
  const id = data[league];
  if (!id) throw new Error(`no lolesports ID for ${league}`);
  return id;
}

export interface Schedule {
  league: League;
  live: EsportEvent[];
  /** Next matches, soonest first. */
  upcoming: EsportEvent[];
  /** Last results, most recent first. */
  results: EsportEvent[];
}

export function splitSchedule(league: League, events: EsportEvent[]): Schedule {
  const byStart = [...events].sort((a, b) => a.startTime.localeCompare(b.startTime));
  return {
    league,
    live: byStart.filter((e) => e.state === "inProgress"),
    upcoming: byStart.filter((e) => e.state === "unstarted").slice(0, LIST_SIZE),
    results: byStart
      .filter((e) => e.state === "completed")
      .reverse()
      .slice(0, LIST_SIZE),
  };
}

/** Upcoming matches and results of a league: lolesports first, Leaguepedia as fallback. */
export async function getSchedule(league: League) {
  const fetchers: Fetcher<EsportEvent[]>[] = [
    ...withLolesports(async () => lolesports.getSchedule(await leagueId(league))),
    { source: "leaguepedia", fetch: () => leaguepedia.getSchedule(league) },
  ];
  const { data, meta } = await cached(`schedule:${league}`, ESPORT_CACHE_MS, fetchers);
  return { ...splitSchedule(league, data), ...meta };
}

/** Ranking of the league's current tournament (lolesports only). */
export async function getStandings(league: League) {
  const fetchers = withLolesports(async (): Promise<Standings> => lolesports.getStandings(await leagueId(league)));
  const { data, meta } = await cached(`standings:${league}`, ESPORT_CACHE_MS, fetchers);
  return { league, ...data, ...meta };
}

/** Matches being played now in the supported leagues (lolesports only, cached 1 min). */
export async function getLive() {
  const { data, meta } = await cached("live", LIVE_CACHE_MS, withLolesports(lolesports.getLive), {
    staleLimitMs: LIVE_STALE_LIMIT_MS,
  });
  return { events: data, ...meta };
}
