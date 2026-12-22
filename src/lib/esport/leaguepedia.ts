import { EsportSourceError, fetchJson } from "./http";
import type { EsportEvent, League } from "./types";

const API = "https://lol.fandom.com/api.php";
const SOURCE = "leaguepedia";
/** Leaguepedia asks API clients to name themselves. */
const USER_AGENT = "SummonerFinder/1.0 (esport fallback)";
/** Matches from this long ago to this far ahead. */
const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** Leaguepedia tournament pages of a league for a season, as a Cargo LIKE pattern. */
export function overviewPattern(league: League, year: number): string {
  switch (league) {
    case "worlds":
      return `${year} Season World Championship%`;
    case "msi":
      return `${year} Mid-Season Invitational%`;
    case "first_stand":
      return `${year} First Stand%`;
    default:
      return `${league.toUpperCase()}/${year} Season/%`;
  }
}

interface CargoRow {
  MatchId: string;
  Team1: string;
  Team2: string;
  Team1Score: string | null;
  Team2Score: string | null;
  Winner: string | null;
  BestOf: string | null;
  "DateTime UTC": string;
  Tab: string | null;
}

const toNumber = (value: string | null) => (value === null || value === "" ? null : Number(value));
const cargoDate = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");

/** Rows of `MatchSchedule` to events. A past match without a winner is left out: its state is unknown. */
export function toEvents(league: League, rows: CargoRow[], now: Date): EsportEvent[] {
  return rows.flatMap((row): EsportEvent[] => {
    const start = new Date(`${row["DateTime UTC"].replace(" ", "T")}Z`);
    const winner = toNumber(row.Winner);
    const state = winner === 1 || winner === 2 ? "completed" : start > now ? "unstarted" : undefined;
    if (!state || !row.Team1 || !row.Team2 || Number.isNaN(start.getTime())) return [];
    const team = (name: string, score: string | null, side: 1 | 2) => ({
      name,
      code: null,
      image: null,
      gameWins: toNumber(score),
      outcome: state === "completed" ? (winner === side ? ("win" as const) : ("loss" as const)) : null,
    });
    return [
      {
        id: row.MatchId,
        league,
        startTime: start.toISOString(),
        state,
        blockName: row.Tab || null,
        bestOf: toNumber(row.BestOf),
        teams: [team(row.Team1, row.Team1Score, 1), team(row.Team2, row.Team2Score, 2)],
      },
    ];
  });
}

/** Matches of the league within 30 days of now, from Leaguepedia's Cargo API. */
export async function getSchedule(league: League, now = new Date()): Promise<EsportEvent[]> {
  const from = new Date(now.getTime() - WINDOW_MS);
  const to = new Date(now.getTime() + WINDOW_MS);
  // Values come from our own league list and dates, never from the request.
  // Around New Year the window spans two seasons.
  const seasons = [...new Set([from.getUTCFullYear(), to.getUTCFullYear()])]
    .map((year) => `MatchSchedule.OverviewPage LIKE "${overviewPattern(league, year)}"`)
    .join(" OR ");
  const where = [
    `(${seasons})`,
    `MatchSchedule.DateTime_UTC >= "${cargoDate(from)}"`,
    `MatchSchedule.DateTime_UTC <= "${cargoDate(to)}"`,
  ].join(" AND ");
  const query = new URLSearchParams({
    action: "cargoquery",
    format: "json",
    tables: "MatchSchedule",
    fields: "MatchId,Team1,Team2,Team1Score,Team2Score,Winner,BestOf,DateTime_UTC,Tab",
    where,
    order_by: "MatchSchedule.DateTime_UTC ASC",
    limit: "200",
  });
  const body = await fetchJson<{ cargoquery?: { title: CargoRow }[]; error?: { code: string } }>(
    SOURCE,
    `${API}?${query.toString()}`,
    { "User-Agent": USER_AGENT },
  );
  if (!body.cargoquery) throw new EsportSourceError(SOURCE, body.error?.code ?? "unexpected answer");
  return toEvents(league, body.cargoquery.map((r) => r.title), now);
}
