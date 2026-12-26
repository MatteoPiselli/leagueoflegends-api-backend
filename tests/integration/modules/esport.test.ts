import { createApp } from "../../../src/create-app";
import { EsportCacheModel } from "../../../src/modules/esport/esport.model";
import { mockFetch } from "../../helpers/esport";
import { ESPORT_PAUSE_MS } from "../../../src/modules/esport/esport.service";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";

useTestDatabase();

const cargoDate = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");
const DAY_MS = 24 * 60 * 60 * 1000;

const played = {
  MatchId: "LP_1",
  Team1: "G2 Esports",
  Team2: "Fnatic",
  Team1Score: "2",
  Team2Score: "0",
  Winner: "1",
  BestOf: "3",
  "DateTime UTC": "2026-06-01 16:00:00",
  Tab: "Week 1",
};
const toCome = {
  ...played,
  MatchId: "LP_2",
  Team1Score: null,
  Team2Score: null,
  Winner: null,
  "DateTime UTC": cargoDate(new Date(Date.now() + DAY_MS)),
};
// Started, result not written yet: Leaguepedia does not say whether it is being played.
const started = { ...toCome, MatchId: "LP_3", "DateTime UTC": cargoDate(new Date(Date.now() - DAY_MS)) };
const leaguepediaAnswer = { cargoquery: [played, started, toCome].map((title) => ({ title })) };

/** Ids of a list of the answer, which supertest leaves untyped. */
const ids = (events: unknown) => (events as { id: string }[]).map((event) => event.id);

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("GET /api/esport/:league/schedule", () => {
  it("splits the matches of Leaguepedia into upcoming and results, then caches them", async () => {
    const fetch = mockFetch({ "lol.fandom.com": leaguepediaAnswer });
    const app = asNext(createApp());

    const res = await app.get("/api/esport/lec/schedule");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ league: "lec", stale: false });
    expect(ids(res.body.data.upcoming)).toEqual(["LP_2"]);
    expect(ids(res.body.data.results)).toEqual(["LP_1"]);
    expect(res.body.data.results[0]).toMatchObject({ teams: [{ name: "G2 Esports", outcome: "win" }, { outcome: "loss" }] });
    expect(fetch.mock.calls.every(([url]) => (url as string).startsWith("https://lol.fandom.com/"))).toBe(true);

    const calls = fetch.mock.calls.length;
    await app.get("/api/esport/lec/schedule");
    expect(fetch.mock.calls.length).toBe(calls);
  });

  it("adds the sigles and logos, and does without the logos when they fail", async () => {
    const cargoquery = [{ title: { ...played, Short1: "G2", Image1: "G2 logo.png", Short2: "FNC", Image2: "FNC logo.png" } }];
    // The square emblem wins over the logo of the team's page, which carries its name.
    const pages = {
      "1": { title: "File:G2 logo.png", imageinfo: [{ thumburl: "https://static.wikia.nocookie.net/g2-name.png" }] },
      "2": { title: `File:${played.Team1}logo square.png`, imageinfo: [{ thumburl: "https://static.wikia.nocookie.net/g2.png" }] },
    };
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

  it("serves the last good answer, marked stale, when Leaguepedia fails", async () => {
    mockFetch({ "lol.fandom.com": leaguepediaAnswer });
    const app = asNext(createApp());
    await app.get("/api/esport/lec/schedule");
    await EsportCacheModel.updateMany({}, { $set: { updatedAt: new Date(0) } }, { timestamps: false });

    mockFetch({});
    const res = await app.get("/api/esport/lec/schedule");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ stale: true, updatedAt: new Date(0).toISOString() });
    expect(ids(res.body.data.results)).toEqual(["LP_1"]);
  });

  it("leaves Leaguepedia alone for a while after a failure, whatever the league", async () => {
    mockFetch({ "lol.fandom.com": leaguepediaAnswer });
    const app = asNext(createApp());
    await app.get("/api/esport/lec/schedule");
    await EsportCacheModel.updateMany({}, { $set: { updatedAt: new Date(0) } }, { timestamps: false });

    const down = mockFetch({});
    await app.get("/api/esport/lec/schedule");
    const calls = down.mock.calls.length;
    const paused = await app.get("/api/esport/lec/schedule");
    expect(paused.body.data).toMatchObject({ stale: true, updatedAt: new Date(0).toISOString() });
    expect((await app.get("/api/esport/lck/schedule")).status).toBe(503);
    expect(down.mock.calls.length).toBe(calls);

    // Once the pause is over, Leaguepedia is asked again.
    await EsportCacheModel.updateOne(
      { key: "failure" },
      { $set: { updatedAt: new Date(Date.now() - ESPORT_PAUSE_MS - 1000) } },
      { timestamps: false },
    );
    mockFetch({ "lol.fandom.com": leaguepediaAnswer });
    expect((await app.get("/api/esport/lec/schedule")).body.data).toMatchObject({ stale: false });
  });

  it("reads an entry kept from the time of two sources", async () => {
    await EsportCacheModel.collection.insertOne({
      key: "schedule:lec",
      source: "leaguepedia",
      data: [{ id: "OLD", league: "lec", startTime: "2026-06-01T16:00:00.000Z", state: "completed", blockName: null, bestOf: 3, teams: [] }],
      updatedAt: new Date(),
    });
    const fetch = mockFetch({});
    const res = await asNext(createApp()).get("/api/esport/lec/schedule");
    expect(res.status).toBe(200);
    expect(ids(res.body.data.results)).toEqual(["OLD"]);
    expect(fetch).not.toHaveBeenCalled();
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

describe("routes removed with lolesports", () => {
  it.each(["/api/esport/live", "/api/esport/lec/standings"])("%s no longer exists", async (path) => {
    expect((await asNext(createApp()).get(path)).status).toBe(404);
  });
});
