import { riot, RiotNotFoundError, riotPath } from "../../lib/riot/client";
import * as repository from "./matches.repository";
import { toMatch } from "./matches.service";
import type { RiotMatch } from "./matches.types";

export interface BackfillResult {
  found: number;
  updated: number;
  /** Matches Riot no longer serves, or that still carry no icon. */
  skipped: number;
  /** Matches Riot could not give this time: a later run takes them again. */
  failed: number;
}

/** After this many failures in a row the key or Riot is down: no point in going on. */
const MAX_FAILURES_IN_A_ROW = 5;
/** Pauses skipped-over after a failure, to let a spent budget come back. */
const PAUSES_AFTER_FAILURE = 12;

/**
 * One-off repair: the matches stored before 2026-12-23 have no profile icon for their players.
 * Reads each of them again from Riot, one at a time with `pauseMs` in between so that the app
 * keeps most of the key's budget (100 calls per 2 minutes), and stores the players again.
 * A match that fails is named and left for a later run; five failures in a row end the run.
 * Safe to stop and run again: a repaired match is no longer found.
 */
export async function backfillProfileIcons(
  pauseMs: number,
  report: (line: string) => void = () => undefined,
  sleep: (ms: number) => Promise<unknown> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<BackfillResult> {
  const matchIds = await repository.findIdsWithoutIcons();
  const result: BackfillResult = { found: matchIds.length, updated: 0, skipped: 0, failed: 0 };
  let failuresInARow = 0;
  for (const [index, matchId] of matchIds.entries()) {
    if (index > 0) await sleep(pauseMs);
    try {
      const { participants } = toMatch(await riot.get<RiotMatch>("regional", riotPath`/lol/match/v5/matches/${matchId}`));
      if (participants.some((p) => p.profileIconId !== null)) {
        await repository.replaceParticipants(matchId, participants);
        result.updated++;
      } else {
        result.skipped++;
      }
      failuresInARow = 0;
    } catch (error) {
      if (error instanceof RiotNotFoundError) {
        result.skipped++;
      } else {
        result.failed++;
        // The message only: an error object could carry the request.
        report(`${matchId} failed: ${error instanceof Error ? error.message : "unknown error"}`);
        if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) {
          report("Too many failures in a row: stopping");
          break;
        }
        await sleep(pauseMs * PAUSES_AFTER_FAILURE);
      }
    }
    if ((index + 1) % 10 === 0) report(`${index + 1}/${matchIds.length}`);
  }
  return result;
}
