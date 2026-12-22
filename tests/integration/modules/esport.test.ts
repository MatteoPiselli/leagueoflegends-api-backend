import { createApp } from "../../../src/create-app";
import * as lolesports from "../../../src/lib/esport/lolesports";
import { EsportCacheModel } from "../../../src/modules/esport/esport.model";
import { lolEvent, lolTeam, mockFetch } from "../../helpers/esport";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";

useTestDatabase();

process.env.LOLESPORTS_API_KEY = "test-lolesports-key";

const leagues = { data: { leagues: [{ id: "LEC_ID", slug: "lec" }, { id: "LPL_ID", slug: "lpl" }] } };
const schedule = {
  data: {
    schedule: {
      events: [
        lolEvent("past", "completed", "2026-06-01T16:00:00Z"),
        lolEvent("live", "inProgress", "2026-06-10T16:00:00Z"),
        lolEvent("next", "unstarted", "2026-06-12T16:00:00Z"),
      ],
    },
  },
};
const leaguepediaAnswer = {
  cargoquery: [
    {
      title: {
        MatchId: "LP_1",
        Team1: "G2 Esports",
        Team2: "Fnatic",
        Team1Score: "2",
        Team2Score: "0",
        Winner: "1",
        BestOf: "3",
        "DateTime UTC": "2026-06-01 16:00:00",
        Tab: "Week 1",
      },
    },
  ],
};

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("GET /api/esport/:league/schedule", () => {
  it("splits lolesports events into live, upcoming and results, then caches them", async () => {
    const fetch = mockFetch({ getLeagues: leagues, getSchedule: schedule });
    const app = asNext(createApp());

    const res = await app.get("/api/esport/lec/schedule");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ league: "lec", source: "lolesports", stale: false });
    expect(res.body.data.live.map((e: { id: string }) => e.id)).toEqual(["live"]);
    expect(res.body.data.upcoming.map((e: { id: string }) => e.id)).toEqual(["next"]);
    expect(res.body.data.results.map((e: { id: string }) => e.id)).toEqual(["past"]);

    const scheduleCall = fetch.mock.calls.find(([url]) => (url as string).includes("getSchedule"))!;
    const scheduleUrl = scheduleCall[0] as string;
    expect(scheduleUrl).toContain("leagueId=LEC_ID");
    // The key travels in a header, not in the URL.
    expect(scheduleUrl).not.toContain("test-lolesports-key");
    expect((scheduleCall[1]!.headers as Record<string, string>)["x-api-key"]).toBe("test-lolesports-key");

    const calls = fetch.mock.calls.length;
    await app.get("/api/esport/lec/schedule");
    expect(fetch.mock.calls.length).toBe(calls);
  });

  it("finds First Stand on lolesports whatever the separator of its slug", async () => {
    const fetch = mockFetch({ getLeagues: { data: { leagues: [{ id: "FS_ID", slug: "first-stand" }] } }, getSchedule: schedule });

    const res = await asNext(createApp()).get("/api/esport/first_stand/schedule");

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ league: "first_stand", source: "lolesports" });
    expect(fetch.mock.calls.some(([url]) => (url as string).includes("leagueId=FS_ID"))).toBe(true);
  });

  it("falls back to Leaguepedia when lolesports fails", async () => {
    mockFetch({ getLeagues: leagues, getSchedule: 500, "lol.fandom.com": leaguepediaAnswer });
    const res = await asNext(createApp()).get("/api/esport/lec/schedule");
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe("leaguepedia");
    expect(res.body.data.results[0]).toMatchObject({ id: "LP_1", teams: [{ name: "G2 Esports", outcome: "win" }, {}] });
  });

  it("adds the sigles and logos of Leaguepedia, and does without the logos when they fail", async () => {
    jest.spyOn(lolesports, "isConfigured").mockReturnValue(false);
    const cargoquery = [{ title: { ...leaguepediaAnswer.cargoquery[0]?.title, Short1: "G2", Image1: "G2 logo.png", Short2: "FNC", Image2: "FNC logo.png" } }];
    const pages = { "1": { title: "File:G2 logo.png", imageinfo: [{ thumburl: "https://static.wikia.nocookie.net/g2.png" }] } };
    mockFetch({ "action=cargoquery": { cargoquery }, "action=query": { query: { pages } } });

    const res = await asNext(createApp()).get("/api/esport/lec/schedule");
    expect(res.body.data.results[0].teams).toMatchObject([
      { code: "G2", image: "https://static.wikia.nocookie.net/g2.png" },
      { code: "FNC", image: null },
    ]);

    // A refusal of MediaWiki comes with status 200.
    for (const [league, answer] of [["lck", 500], ["lcs", { error: { code: "ratelimited" } }]] as const) {
      mockFetch({ "action=cargoquery": { cargoquery }, "action=query": answer });
      const other = await asNext(createApp()).get(`/api/esport/${league}/schedule`);
      expect(other.status).toBe(200);
      expect(other.body.data.results[0].teams).toMatchObject([{ code: "G2", image: null }, { code: "FNC", image: null }]);
    }
  });

  it("goes straight to Leaguepedia without an lolesports key", async () => {
    jest.spyOn(lolesports, "isConfigured").mockReturnValue(false);
    const fetch = mockFetch({ "lol.fandom.com": leaguepediaAnswer });
    const res = await asNext(createApp()).get("/api/esport/lec/schedule");
    expect(res.body.data.source).toBe("leaguepedia");
    expect(fetch.mock.calls.every(([url]) => (url as string).includes("lol.fandom.com"))).toBe(true);
  });

  it("serves the last good answer, marked stale, when every source fails", async () => {
    mockFetch({ getLeagues: leagues, getSchedule: schedule });
    const app = asNext(createApp());
    await app.get("/api/esport/lec/schedule");
    await EsportCacheModel.updateMany({}, { $set: { updatedAt: new Date(0) } }, { timestamps: false });

    mockFetch({});
    const res = await app.get("/api/esport/lec/schedule");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ source: "lolesports", stale: true });
  });

  it("answers ESPORT_UNAVAILABLE without any cache", async () => {
    mockFetch({});
    const res = await asNext(createApp()).get("/api/esport/lec/schedule");
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("ESPORT_UNAVAILABLE");
  });

  it("refuses an unsupported league", async () => {
    const res = await asNext(createApp()).get("/api/esport/lfl/schedule");
    expect(res.status).toBe(400);
  });
});

describe("GET /api/esport/:league/standings", () => {
  it("ranks the running tournament", async () => {
    mockFetch({
      getLeagues: leagues,
      getTournamentsForLeague: {
        data: { leagues: [{ tournaments: [{ id: "T1", slug: "lec_spring_2026", startDate: "2000-01-01", endDate: "2999-01-01" }] }] },
      },
      getStandings: {
        data: { standings: [{ stages: [{ name: "Regular Season", sections: [{ rankings: [{ ordinal: 1, teams: [lolTeam("G2")] }] }] }] }] },
      },
    });
    const res = await asNext(createApp()).get("/api/esport/lec/standings");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      league: "lec",
      tournament: "lec_spring_2026",
      stage: "Regular Season",
      rows: [{ rank: 1, name: "G2", wins: 5, losses: 3 }],
    });
  });

  it("is unavailable without lolesports, as Leaguepedia gives no ranking here", async () => {
    jest.spyOn(lolesports, "isConfigured").mockReturnValue(false);
    const res = await asNext(createApp()).get("/api/esport/lec/standings");
    expect(res.status).toBe(503);
  });
});

describe("GET /api/esport/live", () => {
  it("lists the matches in progress", async () => {
    mockFetch({ getLive: { data: { schedule: { events: [lolEvent("live", "inProgress", "2026-06-10T16:00:00Z")] } } } });
    const res = await asNext(createApp()).get("/api/esport/live");
    expect(res.status).toBe(200);
    expect(res.body.data.events.map((e: { id: string }) => e.id)).toEqual(["live"]);
  });

  it("hides a live answer older than 15 min instead of serving it", async () => {
    mockFetch({ getLive: { data: { schedule: { events: [] } } } });
    const app = asNext(createApp());
    await app.get("/api/esport/live");
    await EsportCacheModel.updateMany({}, { $set: { updatedAt: new Date(Date.now() - 16 * 60_000) } }, { timestamps: false });
    mockFetch({});
    expect((await app.get("/api/esport/live")).status).toBe(503);
  });
});
