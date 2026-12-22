import { getEnv } from "../../config/env";
import { EsportSourceError, fetchJson } from "./http";
import { type EsportEvent, type EsportTeam, LEAGUES, type League, type StandingRow, type Standings } from "./types";

const BASE = "https://esports-api.lolesports.com/persisted/gw";
const SOURCE = "lolesports";

// Shapes of the undocumented lolesports API, reduced to the fields we read.
interface LolTeam {
  name: string;
  code?: string;
  image?: string;
  result?: { outcome: "win" | "loss" | null; gameWins: number } | null;
  record?: { wins: number; losses: number } | null;
}
interface LolEvent {
  id?: string;
  startTime: string;
  state: string;
  type: string;
  blockName?: string;
  league: { slug: string };
  match?: { id: string; teams: LolTeam[]; strategy?: { type: string; count: number } };
}

/** The lolesports API needs its site key; without one this source is skipped. */
export function isConfigured(): boolean {
  return getEnv().LOLESPORTS_API_KEY !== undefined;
}

function get<T>(operation: string, params: Record<string, string>): Promise<T> {
  const key = getEnv().LOLESPORTS_API_KEY;
  if (!key) throw new EsportSourceError(SOURCE, "no API key");
  const query = new URLSearchParams({ hl: "fr-FR", ...params });
  return fetchJson<T>(SOURCE, `${BASE}/${operation}?${query.toString()}`, { "x-api-key": key });
}

// The slugs of First Stand and of the Esports World Cup have not been read on real data:
// "first_stand", "first-stand" and "firststand" are all taken for the first; the second is only
// known as "ewc", and comes from Leaguepedia when lolesports names it otherwise.
const plain = (slug: string) => slug.toLowerCase().replace(/[^a-z0-9]/g, "");
const LEAGUE_BY_SLUG = new Map<string, League>(LEAGUES.map((league) => [plain(league), league]));

/** Our league for a lolesports slug, if we support it. */
export function toLeague(slug: string): League | undefined {
  return LEAGUE_BY_SLUG.get(plain(slug));
}

function toTeam(team: LolTeam): EsportTeam {
  return {
    name: team.name,
    code: team.code || null,
    image: team.image || null,
    gameWins: team.result?.gameWins ?? null,
    outcome: team.result?.outcome ?? null,
  };
}

/** Matches only (no shows), of the supported leagues, with two teams. */
export function toEvents(events: LolEvent[]): EsportEvent[] {
  return events.flatMap((event): EsportEvent[] => {
    const teams = event.match?.teams;
    const league = toLeague(event.league.slug);
    if (event.type !== "match" || !event.match || !teams || teams.length !== 2 || !league) return [];
    if (!["unstarted", "inProgress", "completed"].includes(event.state)) return [];
    return [
      {
        id: event.match.id,
        league,
        startTime: new Date(event.startTime).toISOString(),
        state: event.state as EsportEvent["state"],
        blockName: event.blockName || null,
        bestOf: event.match.strategy?.type === "bestOf" ? event.match.strategy.count : null,
        teams: [toTeam(teams[0]!), toTeam(teams[1]!)],
      },
    ];
  });
}

/** lolesports league IDs by slug, for the supported leagues. */
export async function getLeagueIds(): Promise<Partial<Record<League, string>>> {
  const body = await get<{ data: { leagues: { id: string; slug: string }[] } }>("getLeagues", {});
  return Object.fromEntries(body.data.leagues.flatMap((l) => {
    const league = toLeague(l.slug);
    return league ? [[league, l.id]] : [];
  }));
}

export async function getSchedule(leagueId: string): Promise<EsportEvent[]> {
  const body = await get<{ data: { schedule: { events: LolEvent[] } } }>("getSchedule", { leagueId });
  return toEvents(body.data.schedule.events);
}

export async function getLive(): Promise<EsportEvent[]> {
  const body = await get<{ data: { schedule: { events: LolEvent[] | null } } }>("getLive", {});
  return toEvents(body.data.schedule.events ?? []).filter((e) => e.state === "inProgress");
}

interface LolTournament {
  id: string;
  slug: string;
  startDate: string;
  endDate: string;
}

/** The running tournament, else the last one that started. */
export function currentTournament(tournaments: LolTournament[], today: string): LolTournament | undefined {
  const started = tournaments.filter((t) => t.startDate <= today).sort((a, b) => b.startDate.localeCompare(a.startDate));
  return started.find((t) => t.endDate >= today) ?? started[0];
}

interface LolStage {
  name: string;
  sections: { rankings: { ordinal: number; teams: LolTeam[] }[] }[];
}

/** Ranking of the first stage that has one (the regular season, before playoffs brackets). */
export function toStandings(tournament: string, stages: LolStage[]): Standings | undefined {
  for (const stage of stages) {
    const rows = stage.sections.flatMap((section) =>
      section.rankings.flatMap((ranking) =>
        ranking.teams.map(
          (team): StandingRow => ({
            rank: ranking.ordinal,
            name: team.name,
            code: team.code || null,
            image: team.image || null,
            wins: team.record?.wins ?? 0,
            losses: team.record?.losses ?? 0,
          }),
        ),
      ),
    );
    if (rows.length > 0) return { tournament, stage: stage.name, rows: rows.sort((a, b) => a.rank - b.rank) };
  }
  return undefined;
}

export async function getStandings(leagueId: string, now = new Date()): Promise<Standings> {
  const tournaments = await get<{ data: { leagues: { tournaments: LolTournament[] }[] } }>("getTournamentsForLeague", {
    leagueId,
  });
  const tournament = currentTournament(tournaments.data.leagues[0]?.tournaments ?? [], now.toISOString().slice(0, 10));
  if (!tournament) throw new EsportSourceError(SOURCE, "no tournament");
  const body = await get<{ data: { standings: { stages: LolStage[] }[] } }>("getStandings", { tournamentId: tournament.id });
  const standings = toStandings(tournament.slug, body.data.standings[0]?.stages ?? []);
  if (!standings) throw new EsportSourceError(SOURCE, "no standings");
  return standings;
}
