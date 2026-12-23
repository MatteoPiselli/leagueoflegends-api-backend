import { winrate } from "../../lib/stats";
import { getLatestProfileIcons, getStatsMatches, MATCH_LIST_SIZE } from "../matches/matches.service";
import type { Match, QueueFilter } from "../matches/matches.types";
import { gameStats, groupBy, type PlayedGame, playedGames } from "../matches/played-games";
import type { DayRecord, InsightsBody, ProfileInsights, RoleStats, SharedGames, Streak } from "./profile-insights.types";

/** A teammate needs this many shared games to appear in "Played with". */
export const MIN_SHARED_GAMES = 2;
export const MAX_TEAMMATES = 5;

/** Days are cut at midnight in France, where EUW players mostly live. */
const dayOf = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

/** Current streak: the run of identical results starting from the newest game. */
export function currentStreak(games: PlayedGame[]): Streak | null {
  const first = games[0];
  if (!first) return null;
  const run = games.findIndex((g) => g.me.win !== first.me.win);
  return { result: first.me.win ? "win" : "loss", count: run === -1 ? games.length : run };
}

export function byRole(games: PlayedGame[]): RoleStats[] {
  const roles = groupBy(
    games.filter((g) => g.me.position !== ""),
    (g) => g.me.position,
  );
  return [...roles]
    .map(([role, group]) => ({ role, ...gameStats(group) }))
    .sort((a, b) => b.games - a.games);
}

/** Teammates (same team, not opponents) met at least twice, most frequent first. */
export function playedWith(games: PlayedGame[]): SharedGames[] {
  const mates = new Map<string, Omit<SharedGames, "winrate">>();
  for (const { match, me } of games) {
    for (const p of match.participants) {
      if (p.teamId !== me.teamId || p.puuid === me.puuid) continue;
      // Games come newest first: the first Riot ID seen is the current one.
      const mate = mates.get(p.puuid) ?? { puuid: p.puuid, gameName: p.gameName, tagLine: p.tagLine, games: 0, wins: 0 };
      mate.games++;
      if (me.win) mate.wins++;
      mates.set(p.puuid, mate);
    }
  }
  return [...mates.values()]
    .filter((m) => m.games >= MIN_SHARED_GAMES)
    .map((m) => ({ ...m, winrate: winrate(m.wins, m.games) }))
    .sort((a, b) => b.games - a.games || b.winrate - a.winrate)
    .slice(0, MAX_TEAMMATES);
}

export function byDay(games: PlayedGame[]): DayRecord[] {
  return [...groupBy(games, (g) => dayOf.format(g.match.endedAt))].map(([date, group]) => {
    const { wins, losses } = gameStats(group);
    return { date, wins, losses, matchIds: group.map((g) => g.match.matchId) };
  });
}

/**
 * Summary, roles and days rest on the first 20 matches; teammates on all the matches given, which
 * are 40 with the "all" filter.
 */
export function computeInsights(puuid: string, matches: Match[]): InsightsBody {
  const games = playedGames(puuid, matches.slice(0, MATCH_LIST_SIZE));
  const teamGames = playedGames(puuid, matches);
  return {
    summary: { ...gameStats(games), streak: currentStreak(games) },
    byRole: byRole(games),
    playedWith: playedWith(teamGames),
    playedWithGames: teamGames.length,
    byDay: byDay(games),
  };
}

/**
 * Everything derived from the last matches of a queue filter, without extra Riot calls beyond the
 * matches themselves. Each teammate wears the icon of their newest stored match, whatever its queue:
 * the same one under every filter.
 */
export async function getInsights(puuid: string, queue: QueueFilter): Promise<ProfileInsights> {
  const { matches, updatedAt } = await getStatsMatches(puuid, queue);
  const insights = computeInsights(puuid, matches);
  const icons = await getLatestProfileIcons(insights.playedWith.map((mate) => mate.puuid));
  const playedWith = insights.playedWith.map((mate) => ({ ...mate, profileIconId: icons.get(mate.puuid) ?? null }));
  return { queue, ...insights, playedWith, updatedAt };
}
