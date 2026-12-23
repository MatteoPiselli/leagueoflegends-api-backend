import { isFresh } from "../../lib/cache";
import { AppError, playerNotFound } from "../../lib/errors";
import { orNotFound, riot, RiotNotFoundError, riotPath } from "../../lib/riot/client";
import { getLpReadings } from "../ranked/ranked.service";
import { LEAGUE_LAG_MS, lpChanges, rankedQueueOf } from "./lp-change";
import * as repository from "./matches.repository";
import {
  type Match,
  type MatchList,
  type MatchListItem,
  type Participant,
  type Queue,
  QUEUE_IDS,
  type QueueFilter,
  QUEUES,
  type RiotMatch,
  type RiotParticipant,
} from "./matches.types";

export const MATCH_LIST_CACHE_MS = 5 * 60 * 1000;
export const MATCH_LIST_SIZE = 20;
/**
 * IDs kept per queue list, and the most a view reads. Stats with the "all" filter read that many:
 * twice the others, to rest on more than a handful of games per queue. Each queue keeps as many,
 * so that the 40 newest of the three together are always among them.
 */
export const MATCH_IDS_KEPT = 40;
/** How far back LP readings are read for the oldest listed match. */
const READINGS_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;

function toParticipant(p: RiotParticipant): Participant {
  const [primary, secondary] = p.perks.styles;
  return {
    puuid: p.puuid,
    gameName: p.riotIdGameName,
    tagLine: p.riotIdTagline,
    profileIconId: Number.isSafeInteger(p.profileIcon) ? p.profileIcon! : null,
    championId: p.championId,
    championName: p.championName,
    champLevel: p.champLevel,
    teamId: p.teamId,
    position: p.teamPosition,
    win: p.win,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    cs: p.totalMinionsKilled + p.neutralMinionsKilled,
    gold: p.goldEarned,
    damageToChampions: p.totalDamageDealtToChampions,
    visionScore: p.visionScore,
    items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6],
    summonerSpells: [p.summoner1Id, p.summoner2Id],
    keystone: primary?.selections[0]?.perk ?? 0,
    secondaryStyle: secondary?.style ?? 0,
  };
}

export function toMatch({ metadata, info }: RiotMatch): Match {
  return {
    matchId: metadata.matchId,
    queueId: info.queueId,
    gameVersion: info.gameVersion,
    startedAt: new Date(info.gameCreation),
    endedAt: new Date(info.gameEndTimestamp),
    durationSeconds: info.gameDuration,
    remake: info.participants.some((p) => p.gameEndedInEarlySurrender),
    participants: info.participants.map(toParticipant),
  };
}

/** A match Riot no longer serves is skipped rather than failing the whole list. */
async function fetchMatch(matchId: string): Promise<Match | undefined> {
  try {
    return toMatch(await riot.get<RiotMatch>("regional", riotPath`/lol/match/v5/matches/${matchId}`));
  } catch (error) {
    if (error instanceof RiotNotFoundError) return undefined;
    throw error;
  }
}

/** Stored matches first; the missing ones come from Riot and are stored for good. */
async function loadMatches(matchIds: string[]): Promise<Match[]> {
  const stored = await repository.findMatches(matchIds);
  const known = new Set(stored.map((m) => m.matchId));
  // When one read fails, the matches the others brought back are stored all the same: they cost
  // part of the key's budget, and the next attempt then only asks for what is still missing.
  const answers = await Promise.allSettled(matchIds.filter((id) => !known.has(id)).map(fetchMatch));
  const fetched = answers.flatMap((answer) => (answer.status === "fulfilled" && answer.value ? [answer.value] : []));
  await repository.insertMatches(fetched);
  const failure = answers.find((answer) => answer.status === "rejected");
  if (failure) throw failure.reason;

  const byId = new Map([...stored, ...fetched].map((m) => [m.matchId, m]));
  return matchIds.flatMap((id) => byId.get(id) ?? []);
}

/** LP changes of one ranked queue among `matches` (see lp-change.ts). */
async function queueLpChanges(puuid: string, queue: "solo" | "flex", matches: Match[]): Promise<Map<string, number>> {
  const ranked = matches.filter((m) => rankedQueueOf(m.queueId) === queue);
  if (ranked.length === 0) return new Map();
  const oldest = Math.min(...ranked.map((m) => m.endedAt.getTime()));
  const readings = await getLpReadings(puuid, queue, new Date(oldest - READINGS_LOOKBACK_MS));
  if (readings.length < 2) return new Map();
  // Every stored match of the queue counts, not only the listed ones.
  const played = await repository.findPlayed(
    puuid,
    QUEUE_IDS[queue],
    new Date(readings[0]!.at.getTime() - LEAGUE_LAG_MS),
    readings.at(-1)!.at,
  );
  return lpChanges(readings, played);
}

/** Adds `lpChange` to the matches where the readings make it certain. */
async function withLpChanges(puuid: string, matches: Match[]): Promise<MatchListItem[]> {
  const [solo, flex] = await Promise.all([queueLpChanges(puuid, "solo", matches), queueLpChanges(puuid, "flex", matches)]);
  return matches.map((m) => {
    const lpChange = solo.get(m.matchId) ?? flex.get(m.matchId);
    return lpChange === undefined ? m : { ...m, lpChange };
  });
}

interface MatchIds {
  matchIds: string[];
  updatedAt: Date;
}

/** Riot numbers the matches of a platform in the order they are created. */
const matchNumber = (matchId: string) => Number(matchId.slice(matchId.indexOf("_") + 1));

/** The last 40 match IDs of one queue: cached 5 min, else from Riot. */
async function getQueueMatchIds(puuid: string, queue: Queue, now: number, maxAgeMs: number): Promise<MatchIds> {
  const cached = await repository.findList(puuid, queue);
  if (cached && isFresh(cached.updatedAt, maxAgeMs, now)) return cached;

  const matchIds = await orNotFound(
    riot.get<string[]>(
      "regional",
      riotPath`/lol/match/v5/matches/by-puuid/${puuid}/ids?start=0&count=${MATCH_IDS_KEPT}&queue=${QUEUE_IDS[queue]}`,
    ),
    () => playerNotFound(),
  );
  return { matchIds, updatedAt: await repository.saveList(puuid, queue, matchIds) };
}

/**
 * The last match IDs of a queue filter, newest first. "all" is Solo/Duo, Flex and Normal together and
 * nothing else (no ARAM, no Arena): Riot has no such filter, so it is the three queue lists merged,
 * as old as the oldest of them.
 */
async function getMatchIds(puuid: string, queue: QueueFilter, now: number, maxAgeMs: number): Promise<MatchIds> {
  if (queue !== "all") return getQueueMatchIds(puuid, queue, now, maxAgeMs);
  const lists = await Promise.all(QUEUES.map((q) => getQueueMatchIds(puuid, q, now, maxAgeMs)));
  return {
    matchIds: lists
      .flatMap((list) => list.matchIds)
      .sort((a, b) => matchNumber(b) - matchNumber(a))
      .slice(0, MATCH_IDS_KEPT),
    updatedAt: new Date(Math.min(...lists.map((list) => list.updatedAt.getTime()))),
  };
}

/**
 * The player's last 20 matches for a queue filter. The ID list is cached
 * 5 min; match details are stored for good.
 */
export async function getMatchList(puuid: string, queue: QueueFilter, now = Date.now()): Promise<MatchList> {
  const { matches, updatedAt } = await getMatches(puuid, queue, now);
  return { matches: await withLpChanges(puuid, matches), updatedAt };
}

/**
 * The same last matches without LP changes, for the views computed from them (`maxAgeMs` shortens
 * the list cache).
 */
export async function getMatches(
  puuid: string,
  queue: QueueFilter,
  now = Date.now(),
  maxAgeMs = MATCH_LIST_CACHE_MS,
  size = MATCH_LIST_SIZE,
): Promise<{ matches: Match[]; updatedAt: Date }> {
  const { matchIds, updatedAt } = await getMatchIds(puuid, queue, now, maxAgeMs);
  return { matches: await loadMatches(matchIds.slice(0, size)), updatedAt };
}

/** The matches the stats views count: the last 40 with the "all" filter, the last 20 of a queue. */
export function getStatsMatches(puuid: string, queue: QueueFilter): Promise<{ matches: Match[]; updatedAt: Date }> {
  return getMatches(puuid, queue, Date.now(), MATCH_LIST_CACHE_MS, queue === "all" ? MATCH_IDS_KEPT : MATCH_LIST_SIZE);
}

/** The newest profile icon each of these players wears in the stored matches, whatever the queue. */
export function getLatestProfileIcons(puuids: string[]): Promise<Map<string, number>> {
  return repository.findLatestIcons(puuids);
}

/** One match, from the database or, the first time, from Riot. */
export async function getMatch(matchId: string): Promise<Match> {
  const stored = await repository.findMatch(matchId);
  if (stored) return stored;
  const match = await fetchMatch(matchId);
  if (!match) throw new AppError(404, "MATCH_NOT_FOUND", "No such match");
  await repository.insertMatches([match]);
  return match;
}
