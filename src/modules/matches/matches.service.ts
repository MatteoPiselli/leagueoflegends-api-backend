import { isFresh } from "../../lib/cache";
import { AppError, playerNotFound } from "../../lib/errors";
import { orNotFound, riot, RiotBadResponseError, RiotNotFoundError, riotPath } from "../../lib/riot/client";
import { getLpReadings, getRanked } from "../ranked/ranked.service";
import { LEAGUE_LAG_MS, lpGroups, rankedQueueOf } from "./lp-change";
import * as repository from "./matches.repository";
import { type RiotMatch, riotMatch, riotMatchIds, type RiotParticipant } from "./matches.riot";
import {
  type LpGroup,
  type Match,
  type MatchList,
  type MatchRank,
  type MatchRanks,
  type Participant,
  type Queue,
  QUEUE_IDS,
  type QueueFilter,
  QUEUES,
} from "./matches.types";

export const MATCH_LIST_CACHE_MS = 5 * 60 * 1000;
export const MATCH_LIST_SIZE = 20;
/** The most matches a list answer can hold: the player asks for more ten at a time, up to here. */
export const MATCH_LIST_MAX = 100;
/**
 * IDs kept per queue list: all Riot gives in one call, which costs the same as a shorter list.
 * Each queue keeps as many as the longest answer, so that the newest of the three together are
 * always among them.
 */
export const MATCH_IDS_KEPT = MATCH_LIST_MAX;
/** Stats with the "all" filter read twice the others, to rest on more than a handful of games per queue. */
export const ALL_QUEUES_STATS_SIZE = 40;
/**
 * The most matches one list answer asks Riot for. A longer answer is cut short of what it cannot
 * afford and says there is more: whatever size is asked, a call never costs more of the key's budget
 * than a first page does.
 */
const LIST_FETCH_BUDGET = MATCH_LIST_SIZE;
/** How far back LP readings are read for the oldest listed match. */
const READINGS_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;

function toParticipant(p: RiotParticipant): Participant {
  const [primary, secondary] = p.perks.styles;
  return {
    puuid: p.puuid,
    gameName: p.riotIdGameName,
    tagLine: p.riotIdTagline,
    profileIconId: p.profileIcon ?? null,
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
    return toMatch(await riot.get("regional", riotPath`/lol/match/v5/matches/${matchId}`, riotMatch));
  } catch (error) {
    if (error instanceof RiotNotFoundError) return undefined;
    // The client names the wrong fields, not the match they belong to.
    if (error instanceof RiotBadResponseError) console.error(`Match ${matchId} left out: unreadable`);
    throw error;
  }
}

/**
 * Stored matches first; the missing ones come from Riot and are stored for good. No more than
 * `budget` of them are asked for: the list then stops before the first match left out, and is not
 * `complete`. A match Riot no longer serves is never stored, so it is asked for again each time and
 * takes one place of the budget: accepted, such matches are rare and the budget still holds. The same
 * goes for a match whose answer cannot be read, so that one odd match never hides the others; it comes
 * back once the answer or our schema is fixed. When nothing at all can be read, that is an error.
 */
async function loadWithin(matchIds: string[], budget: number): Promise<{ matches: Match[]; complete: boolean }> {
  const stored = await repository.findMatches(matchIds);
  const known = new Set(stored.map((m) => m.matchId));
  const missing = matchIds.filter((id) => !known.has(id));
  const complete = missing.length <= budget;
  const listed = complete ? matchIds : matchIds.slice(0, matchIds.indexOf(missing[budget]!));
  // When one read fails, the matches the others brought back are stored all the same: they cost
  // part of the key's budget, and the next attempt then only asks for what is still missing.
  const answers = await Promise.allSettled(missing.slice(0, budget).map(fetchMatch));
  const fetched = answers.flatMap((answer) => (answer.status === "fulfilled" && answer.value ? [answer.value] : []));
  await repository.insertMatches(fetched);
  const failures = answers.filter((answer) => answer.status === "rejected");
  const fatal = failures.find(({ reason }) => !(reason instanceof RiotBadResponseError));
  if (fatal) throw fatal.reason;

  const byId = new Map([...stored, ...fetched].map((m) => [m.matchId, m]));
  const matches = listed.flatMap((id) => byId.get(id) ?? []);
  if (matches.length === 0 && failures.length > 0) throw new RiotBadResponseError();
  return { matches, complete };
}

/** Every listed match, whatever it costs: for the views that count a fixed number of them. */
async function loadMatches(matchIds: string[]): Promise<Match[]> {
  return (await loadWithin(matchIds, Infinity)).matches;
}

/** LP groups of one ranked queue that hold one of `matches` (see lp-change.ts). */
async function queueLpGroups(puuid: string, queue: "solo" | "flex", matches: Match[]): Promise<LpGroup[]> {
  const ranked = matches.filter((m) => rankedQueueOf(m.queueId) === queue);
  if (ranked.length === 0) return [];
  const oldest = Math.min(...ranked.map((m) => m.endedAt.getTime()));
  const readings = await getLpReadings(puuid, queue, new Date(oldest - READINGS_LOOKBACK_MS));
  if (readings.length < 2) return [];
  // Every stored match of the queue counts, not only the listed ones.
  const played = await repository.findPlayed(
    puuid,
    QUEUE_IDS[queue],
    new Date(readings[0]!.at.getTime() - LEAGUE_LAG_MS),
    readings.at(-1)!.at,
  );
  const listed = new Set(ranked.map((m) => m.matchId));
  return lpGroups(readings, played).filter((group) => group.matchIds.some((matchId) => listed.has(matchId)));
}

/** The LP groups of the listed matches, and `lpChange` on each match that is a group of its own. */
async function withLp(puuid: string, matches: Match[]): Promise<Pick<MatchList, "matches" | "lpGroups">> {
  const groups = (await Promise.all([queueLpGroups(puuid, "solo", matches), queueLpGroups(puuid, "flex", matches)])).flat();
  const alone = new Map(groups.filter((group) => group.matchIds.length === 1).map((group) => [group.matchIds[0]!, group.lpChange]));
  return {
    matches: matches.map((m) => {
      const lpChange = alone.get(m.matchId);
      return lpChange === undefined ? m : { ...m, lpChange };
    }),
    lpGroups: groups,
  };
}

interface MatchIds {
  matchIds: string[];
  updatedAt: Date;
}

/** Riot numbers the matches of a platform in the order they are created. */
const matchNumber = (matchId: string) => Number(matchId.slice(matchId.indexOf("_") + 1));

/** The last 100 match IDs of one queue: cached 5 min, else from Riot. */
async function getQueueMatchIds(puuid: string, queue: Queue, now: number, maxAgeMs: number): Promise<MatchIds> {
  const cached = await repository.findList(puuid, queue);
  if (cached && isFresh(cached.updatedAt, maxAgeMs, now)) return cached;

  const matchIds = await orNotFound(
    riot.get(
      "regional",
      riotPath`/lol/match/v5/matches/by-puuid/${puuid}/ids?start=0&count=${MATCH_IDS_KEPT}&queue=${QUEUE_IDS[queue]}`,
      riotMatchIds,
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
 * The player's last `count` matches for a queue filter, fewer when they would cost Riot too many
 * calls at once. The ID list is cached 5 min; match details are stored for good.
 */
export async function getMatchList(puuid: string, queue: QueueFilter, count = MATCH_LIST_SIZE, now = Date.now()): Promise<MatchList> {
  const { matchIds, updatedAt } = await getMatchIds(puuid, queue, now, MATCH_LIST_CACHE_MS);
  const { matches, complete } = await loadWithin(matchIds.slice(0, count), LIST_FETCH_BUDGET);
  return { ...(await withLp(puuid, matches)), hasMore: !complete || matchIds.length > count, updatedAt };
}

/**
 * The last `size` matches without LP changes, for the views computed from them (`maxAgeMs` shortens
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
  return getMatches(puuid, queue, Date.now(), MATCH_LIST_CACHE_MS, queue === "all" ? ALL_QUEUES_STATS_SIZE : MATCH_LIST_SIZE);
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

/** The rank a player holds now in one ranked queue; `null` when unranked there, or when Riot no longer knows the player. */
async function currentRank(puuid: string, queue: "solo" | "flex", now: number): Promise<MatchRank | null> {
  try {
    const entry = (await getRanked(puuid, now))[queue];
    return entry && { tier: entry.tier, division: entry.division };
  } catch (error) {
    if (error instanceof AppError && error.code === "SUMMONER_NOT_FOUND") return null;
    throw error;
  }
}

/**
 * The rank of each player of a match, in the order of `participants`. Riot does not tell the rank a
 * player had during a match: the ranks are read the first time they are asked for, then kept with the
 * match for good. Flex ranks for a Flex match, Solo/Duo ranks for any other queue.
 */
export async function getMatchRanks(matchId: string, now = Date.now()): Promise<MatchRanks> {
  const match = await getMatch(matchId);
  if (match.ranks && match.ranksAt) return { ranks: match.ranks, recordedAt: match.ranksAt };

  const queue = match.queueId === QUEUE_IDS.flex ? "flex" : "solo";
  // Every read is awaited, so that those that succeed are in the ranked cache for the next attempt.
  // One failure keeps nothing: a partial list stored for good would never be completed.
  const answers = await Promise.allSettled(match.participants.map((p) => currentRank(p.puuid, queue, now)));
  const ranks = answers.map((answer) => {
    if (answer.status === "rejected") throw answer.reason;
    return answer.value;
  });
  await repository.addRanks(matchId, ranks, new Date(now));

  // Read back: when two requests race, both answer what the first one stored.
  const stored = await repository.findMatch(matchId);
  return { ranks: stored?.ranks ?? ranks, recordedAt: stored?.ranksAt ?? new Date(now) };
}
