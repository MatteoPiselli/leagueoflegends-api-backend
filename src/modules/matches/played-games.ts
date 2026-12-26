import { kda, round1, winrate } from "../../lib/stats";
import type { Match, Participant } from "./matches.types";

/** A counted game of the player: the match and the player's own line. */
export interface PlayedGame {
  match: Match;
  me: Participant;
}

/** The player's counted games: remakes and matches without the player are left out. */
export function playedGames(puuid: string, matches: Match[]): PlayedGame[] {
  return matches.flatMap((match) => {
    const me = match.remake ? undefined : match.participants.find((p) => p.puuid === puuid);
    return me ? [{ match, me }] : [];
  });
}

/** Results and averages over a set of games, as every stats view shows them. */
export interface GameStats {
  games: number;
  wins: number;
  losses: number;
  /** 0 to 100, one decimal. */
  winrate: number;
  /** Averages per game, one decimal. */
  kills: number;
  deaths: number;
  assists: number;
  /** (kills + assists) / deaths over all games; `null` when the player never died. */
  kda: number | null;
  csPerMinute: number;
}

export function gameStats(games: PlayedGame[]): GameStats {
  let wins = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let cs = 0;
  let minutes = 0;
  for (const { match, me } of games) {
    if (me.win) wins++;
    kills += me.kills;
    deaths += me.deaths;
    assists += me.assists;
    cs += me.cs;
    minutes += match.durationSeconds / 60;
  }
  const count = games.length;
  const average = (total: number) => (count === 0 ? 0 : round1(total / count));
  return {
    games: count,
    wins,
    losses: count - wins,
    winrate: winrate(wins, count),
    kills: average(kills),
    deaths: average(deaths),
    assists: average(assists),
    kda: kda(kills, deaths, assists),
    csPerMinute: minutes === 0 ? 0 : round1(cs / minutes),
  };
}

/** Groups games by a key (champion, role, day...), keeping first-seen order. */
export function groupBy<K>(games: PlayedGame[], key: (game: PlayedGame) => K): Map<K, PlayedGame[]> {
  const groups = new Map<K, PlayedGame[]>();
  for (const game of games) {
    const k = key(game);
    const group = groups.get(k);
    if (group) group.push(game);
    else groups.set(k, [game]);
  }
  return groups;
}
