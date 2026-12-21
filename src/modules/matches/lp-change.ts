import type { Queue } from "../ranked/ranked.types";
import { QUEUE_IDS } from "./matches.types";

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
 * LP gained or lost per match, only where it is certain. For each pair of
 * consecutive readings, the match gets the LP difference when:
 * - exactly one game was counted between them (wins + losses grew by 1),
 * - exactly one known match of the queue ended in [before.at − lag, after.at],
 * - and its result matches the counter that moved.
 * A match that qualifies for two pairs is ambiguous and gets nothing.
 * Anything else (several games, unknown matches, decay, placements) gives nothing.
 */
export function lpChanges(readings: LpReading[], matches: PlayedMatch[]): Map<string, number> {
  const changes = new Map<string, number>();
  const ambiguous = new Set<string>();
  const sorted = [...readings].sort((a, b) => a.at.getTime() - b.at.getTime());

  for (let i = 1; i < sorted.length; i++) {
    const before = sorted[i - 1]!;
    const after = sorted[i]!;
    const wonOne = after.wins - before.wins === 1 && after.losses === before.losses;
    const lostOne = after.losses - before.losses === 1 && after.wins === before.wins;
    if (!wonOne && !lostOne) continue;

    const from = before.at.getTime() - LEAGUE_LAG_MS;
    const to = after.at.getTime();
    const inWindow = matches.filter((m) => m.endedAt.getTime() >= from && m.endedAt.getTime() <= to);
    if (inWindow.length !== 1 || inWindow[0]!.win !== wonOne) continue;

    const start = ladderPosition(before);
    const end = ladderPosition(after);
    if (start === undefined || end === undefined) continue;
    const { matchId } = inWindow[0]!;
    if (changes.has(matchId)) ambiguous.add(matchId);
    changes.set(matchId, end - start);
  }
  for (const matchId of ambiguous) changes.delete(matchId);
  return changes;
}
