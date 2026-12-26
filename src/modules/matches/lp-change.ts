import type { Queue } from "../ranked/ranked.types";
import { type LpGroup, QUEUE_IDS } from "./matches.types";

/** One LP reading, as stored in `lp_snapshots`. */
export interface LpReading {
  tier: string;
  division: string;
  lp: number;
  wins: number;
  losses: number;
  at: Date;
}

/** A ranked match of the player, reduced to what the LP rule needs. */
export interface PlayedMatch {
  matchId: string;
  endedAt: Date;
  win: boolean;
  /** Ended in the first minutes: it counts as neither a win nor a loss. */
  remake: boolean;
}

const TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND"];
const DIVISIONS = ["IV", "III", "II", "I"];
/** Master, Grandmaster and Challenger share one LP ladder starting above Diamond I. */
const MASTER_FLOOR = TIERS.length * 400;

/**
 * Riot updates league data a little after a match ends: a match that ended
 * this long before a reading may still be missing from it.
 */
export const LEAGUE_LAG_MS = 15 * 60 * 1000;
/** Two readings further apart say too little: a new season or weeks of decay may hide between them. */
export const READINGS_MAX_GAP_MS = 7 * 24 * 60 * 60 * 1000;

/** Position on a continuous ladder, so that promotions and demotions subtract correctly. */
export function ladderPosition({ tier, division, lp }: Pick<LpReading, "tier" | "division" | "lp">): number | undefined {
  const tierIndex = TIERS.indexOf(tier);
  if (tierIndex >= 0) {
    const divisionIndex = DIVISIONS.indexOf(division);
    return divisionIndex < 0 ? undefined : tierIndex * 400 + divisionIndex * 100 + lp;
  }
  return ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(tier) ? MASTER_FLOOR + lp : undefined;
}

const RANKED_QUEUES: readonly Queue[] = ["solo", "flex"];

export function rankedQueueOf(queueId: number): Queue | undefined {
  return RANKED_QUEUES.find((queue) => QUEUE_IDS[queue] === queueId);
}

/**
 * LP gained or lost between consecutive readings, only where the matches behind it are certain.
 * For each pair of readings at most 7 days apart where games were counted (wins and losses never
 * went down), a group is kept when it has as many wins and as many losses as the counters moved,
 * and no remake:
 * - the matches that ended after the first reading, provided every match that ended up to 15 min
 *   before it already belongs to an earlier group: Riot may not have counted such a match yet, and
 *   it could be the one the counters speak of;
 * - failing that, those matches together with the ones of these 15 min.
 * A match that two groups claim is ambiguous: both groups are dropped.
 * Anything else (unknown matches, placements, a new season) gives nothing. What moved the LP
 * between the two readings without a game (a dodge, decay) is part of the group's LP.
 */
export function lpGroups(readings: LpReading[], matches: PlayedMatch[]): LpGroup[] {
  // Two readings of the same instant: the one with fewer games counted came first.
  const sortedReadings = [...readings].sort((a, b) => a.at.getTime() - b.at.getTime() || a.wins + a.losses - (b.wins + b.losses));
  const sortedMatches = [...matches].sort((a, b) => a.endedAt.getTime() - b.endedAt.getTime());
  const groups: LpGroup[] = [];
  const claims = new Map<string, number>();

  for (let i = 1; i < sortedReadings.length; i++) {
    const before = sortedReadings[i - 1]!;
    const after = sortedReadings[i]!;
    const won = after.wins - before.wins;
    const lost = after.losses - before.losses;
    if (won < 0 || lost < 0 || won + lost === 0) continue;
    if (after.at.getTime() - before.at.getTime() > READINGS_MAX_GAP_MS) continue;
    const start = ladderPosition(before);
    const end = ladderPosition(after);
    if (start === undefined || end === undefined) continue;

    const explains = (group: PlayedMatch[]) =>
      group.every((m) => !m.remake) && group.filter((m) => m.win).length === won && group.length === won + lost;
    const upTo = sortedMatches.filter((m) => m.endedAt.getTime() <= after.at.getTime());
    const since = upTo.filter((m) => m.endedAt.getTime() > before.at.getTime());
    const withLag = upTo.filter((m) => m.endedAt.getTime() >= before.at.getTime() - LEAGUE_LAG_MS);
    const lagIsSettled = withLag.every((m) => since.includes(m) || claims.has(m.matchId));
    const group = explains(since) ? (lagIsSettled ? since : undefined) : explains(withLag) ? withLag : undefined;
    if (!group) continue;

    for (const { matchId } of group) claims.set(matchId, (claims.get(matchId) ?? 0) + 1);
    groups.push({ matchIds: group.map((m) => m.matchId), lpChange: end - start });
  }
  return groups.filter((group) => group.matchIds.every((matchId) => claims.get(matchId) === 1));
}
