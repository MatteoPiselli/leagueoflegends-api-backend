import { EsportSourceError, fetchJson } from "./http";
import type { EsportEvent, League } from "./types";

const API = "https://lol.fandom.com/api.php";
const SOURCE = "leaguepedia";
/** Leaguepedia asks API clients to name themselves. */
const USER_AGENT = "SummonerFinder/1.0 (esport fallback)";
/** Matches from this long ago to this far ahead. */
const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
/** Width asked for a logo: the app shows it in a square of 36 px at most, twice that on dense screens. */
const LOGO_WIDTH = 96;
/** Logos must not make the matches late: the home page gives up on the whole block after 12 s. */
const LOGOS_TIMEOUT_MS = 3_000;
/** Titles per `imageinfo` call, the limit for anonymous clients. */
const TITLES_PER_CALL = 50;

/** Leaguepedia tournament pages of a league for a season, as a Cargo LIKE pattern. */
export function overviewPattern(league: League, year: number): string {
  switch (league) {
    case "worlds":
      return `${year} Season World Championship%`;
    case "msi":
      return `${year} Mid-Season Invitational%`;
    case "first_stand":
      return `${year} First Stand%`;
    case "ewc":
      // The page itself only: its subpages are the online qualifiers.
      return `Esports World Cup ${year}`;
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
  /** From the `Teams` table: absent for a team without a page. */
  Short1?: string | null;
  Short2?: string | null;
  /** Name of the logo file, to be turned into an address. */
  Image1?: string | null;
  Image2?: string | null;
}

const toNumber = (value: string | null) => (value === null || value === "" ? null : Number(value));
const cargoDate = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");

/** Rows of `MatchSchedule` to events. A past match without a winner is left out: its state is unknown. */
export function toEvents(
  league: League,
  rows: CargoRow[],
  now: Date,
  logos: ReadonlyMap<string, string> = new Map(),
): EsportEvent[] {
  return rows.flatMap((row): EsportEvent[] => {
    const start = new Date(`${row["DateTime UTC"].replace(" ", "T")}Z`);
    const winner = toNumber(row.Winner);
    const state = winner === 1 || winner === 2 ? "completed" : start > now ? "unstarted" : undefined;
    if (!state || !row.Team1 || !row.Team2 || Number.isNaN(start.getTime())) return [];
    const team = (name: string, score: string | null, side: 1 | 2) => ({
      // "Team Secret (Vietnamese Team)": the wiki tells namesakes apart in the page name.
      name: name.replace(/ \([^)]*\)$/, ""),
      code: row[`Short${side}`] || null,
      image: logos.get(row[`Image${side}`] ?? "") ?? null,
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

interface ImageInfo {
  /** MediaWiki reports its refusals (rate limit, lag) in the body, with status 200. */
  error?: { code: string };
  query?: {
    /** Titles as asked to titles as stored, when they differ. */
    normalized?: { from: string; to: string }[];
    pages?: Record<string, { title: string; imageinfo?: { thumburl?: string }[] }>;
  };
}

/** Addresses of the logo files, by file name. A file the wiki does not have is left out. */
export function toLogos(files: string[], body: ImageInfo): Map<string, string> {
  const stored = new Map(body.query?.normalized?.map(({ from, to }) => [from, to]));
  const urls = new Map(
    Object.values(body.query?.pages ?? {}).flatMap(({ title, imageinfo }) => {
      const url = imageinfo?.[0]?.thumburl;
      return url ? [[title, url] as const] : [];
    }),
  );
  return new Map(
    files.flatMap((file) => {
      const url = urls.get(stored.get(`File:${file}`) ?? `File:${file}`);
      return url ? [[file, url] as const] : [];
    }),
  );
}

/** Logos are a bonus: when they cannot be read, the matches are shown without them. */
async function getLogos(files: string[]): Promise<Map<string, string>> {
  const logos = new Map<string, string>();
  try {
    for (let i = 0; i < files.length; i += TITLES_PER_CALL) {
      const batch = files.slice(i, i + TITLES_PER_CALL);
      const query = new URLSearchParams({
        action: "query",
        format: "json",
        prop: "imageinfo",
        iiprop: "url",
        iiurlwidth: String(LOGO_WIDTH),
        titles: batch.map((file) => `File:${file}`).join("|"),
      });
      const body = await fetchJson<ImageInfo>(
        SOURCE,
        `${API}?${query.toString()}`,
        { "User-Agent": USER_AGENT },
        LOGOS_TIMEOUT_MS,
      );
      if (body.error) throw new EsportSourceError(SOURCE, body.error.code);
      for (const [file, url] of toLogos(batch, body)) logos.set(file, url);
    }
  } catch (error) {
    console.error(`Esport logos unavailable: ${(error as Error).message}`);
  }
  return logos;
}

/** Matches of the league within 30 days of now, from Leaguepedia's Cargo API. */
export async function getSchedule(league: League, now = new Date()): Promise<EsportEvent[]> {
  const from = new Date(now.getTime() - WINDOW_MS);
  const to = new Date(now.getTime() + WINDOW_MS);
  // Values come from our own league list and dates, never from the request.
  // Around New Year the window spans two seasons.
  const seasons = [...new Set([from.getUTCFullYear(), to.getUTCFullYear()])]
    .map((year) => `MS.OverviewPage LIKE "${overviewPattern(league, year)}"`)
    .join(" OR ");
  const where = [
    `(${seasons})`,
    `MS.DateTime_UTC >= "${cargoDate(from)}"`,
    `MS.DateTime_UTC <= "${cargoDate(to)}"`,
  ].join(" AND ");
  const query = new URLSearchParams({
    action: "cargoquery",
    format: "json",
    // Left joins: a team without a page keeps its match, without sigle or logo.
    tables: "MatchSchedule=MS,Teams=T1,Teams=T2",
    join_on: "MS.Team1=T1.OverviewPage,MS.Team2=T2.OverviewPage",
    fields:
      "MS.MatchId,MS.Team1,MS.Team2,MS.Team1Score,MS.Team2Score,MS.Winner,MS.BestOf,MS.DateTime_UTC,MS.Tab," +
      "T1.Short=Short1,T1.Image=Image1,T2.Short=Short2,T2.Image=Image2",
    where,
    order_by: "MS.DateTime_UTC ASC",
    limit: "200",
  });
  const body = await fetchJson<{ cargoquery?: { title: CargoRow }[]; error?: { code: string } }>(
    SOURCE,
    `${API}?${query.toString()}`,
    { "User-Agent": USER_AGENT },
  );
  if (!body.cargoquery) throw new EsportSourceError(SOURCE, body.error?.code ?? "unexpected answer");
  const rows = body.cargoquery.map((r) => r.title);
  const files = [...new Set(rows.flatMap((row) => [row.Image1, row.Image2]).filter((file) => !!file))] as string[];
  return toEvents(league, rows, now, await getLogos(files));
}
