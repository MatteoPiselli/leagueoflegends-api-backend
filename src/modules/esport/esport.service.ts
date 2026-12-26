import { isFresh } from "../../lib/cache";
import { AppError } from "../../lib/errors";
import * as leaguepedia from "../../lib/esport/leaguepedia";
import type { EsportEvent, League } from "../../lib/esport/types";
import * as repository from "./esport.repository";

export const ESPORT_CACHE_MS = 15 * 60 * 1000;
export const LIST_SIZE = 10;

export interface Schedule {
  league: League;
  /** Next matches, soonest first. */
  upcoming: EsportEvent[];
  /** Last results, most recent first. */
  results: EsportEvent[];
}

export function splitSchedule(league: League, events: EsportEvent[]): Schedule {
  const byStart = [...events].sort((a, b) => a.startTime.localeCompare(b.startTime));
  return {
    league,
    upcoming: byStart.filter((e) => e.state === "unstarted").slice(0, LIST_SIZE),
    results: byStart
      .filter((e) => e.state === "completed")
      .reverse()
      .slice(0, LIST_SIZE),
  };
}

/**
 * Fresh cache, else Leaguepedia; if it fails, the last good answer whatever
 * its age, marked stale, else ESPORT_UNAVAILABLE.
 */
async function cachedEvents(league: League): Promise<{ events: EsportEvent[]; stale: boolean; updatedAt: Date }> {
  const key = `schedule:${league}`;
  const entry = await repository.find<EsportEvent[]>(key);
  if (entry && isFresh(entry.updatedAt, ESPORT_CACHE_MS)) return { events: entry.data, stale: false, updatedAt: entry.updatedAt };
  let events: EsportEvent[];
  try {
    events = await leaguepedia.getSchedule(league);
  } catch (error) {
    // An unofficial source breaks: log and serve what was kept.
    console.error(`Esport source failed for ${key}: ${(error as Error).message}`);
    if (entry) return { events: entry.data, stale: true, updatedAt: entry.updatedAt };
    throw new AppError(503, "ESPORT_UNAVAILABLE", "Esport data is unavailable");
  }
  const saved = await repository.save(key, events);
  return { events, stale: false, updatedAt: saved.updatedAt };
}

/** Upcoming matches and results of a league, with the age of the answer. */
export async function getSchedule(league: League) {
  const { events, stale, updatedAt } = await cachedEvents(league);
  return { ...splitSchedule(league, events), stale, updatedAt };
}
