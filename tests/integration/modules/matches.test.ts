import { AppError } from "../../../src/lib/errors";
import { createApp } from "../../../src/create-app";
import { MatchListModel, MatchModel } from "../../../src/modules/matches/matches.model";
import { type Queue, QUEUE_IDS } from "../../../src/modules/matches/matches.types";
import { LpSnapshotModel, RankedModel } from "../../../src/modules/ranked/ranked.model";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";
import { matchIdsPath, matchIdsRoutes, mockRiot } from "../../helpers/riot";
import { riotMatch } from "../../helpers/riot-match";

useTestDatabase();

const PUUID = "p".repeat(78);
const T0 = Date.UTC(2026, 11, 21, 12);
const min = (n: number) => T0 + n * 60_000;
// The "all" filter reads the three queue lists; here the matches are Solo/Duo unless said otherwise.
const soloIds = (ids: unknown) => matchIdsRoutes(PUUID, { solo: ids });
// The three lists are asked at once: their order is not fixed, so paths are compared sorted.
const listPaths = Object.keys(matchIdsRoutes(PUUID)).sort();
const matchPath = (id: string) => `/lol/match/v5/matches/${id}`;
/** The match IDs of a list answer. */
const listed = (body: unknown) => (body as { data: { matches: { matchId: string }[] } }).data.matches.map((m) => m.matchId);

describe("GET /api/summoners/:puuid/matches", () => {
  it("lists the last matches, newest first, and stores each match once", async () => {
    const get = mockRiot({
      ...soloIds(["EUW1_2", "EUW1_1"]),
      [matchPath("EUW1_2")]: riotMatch("EUW1_2", PUUID, { endedAt: min(60) }),
      [matchPath("EUW1_1")]: riotMatch("EUW1_1", PUUID, { endedAt: min(0) }),
    });
    const app = asNext(createApp());

    const res = await app.get(`/api/summoners/${PUUID}/matches`);
    expect(res.status).toBe(200);
    expect(res.body.data.matches.map((m: { matchId: string }) => m.matchId)).toEqual(["EUW1_2", "EUW1_1"]);
    expect(res.body.data.matches[0].participants).toHaveLength(10);
    expect(res.body.data.matches[0]).not.toHaveProperty("_id");
    // The three queue lists and the two matches.
    expect(get).toHaveBeenCalledTimes(5);

    // Within 5 min: neither the lists nor the matches go back to Riot.
    await app.get(`/api/summoners/${PUUID}/matches`);
    expect(get).toHaveBeenCalledTimes(5);
    await expect(MatchModel.countDocuments()).resolves.toBe(2);
  });

  it("only fetches the matches it does not have yet", async () => {
    mockRiot({
      ...soloIds(["EUW1_1"]),
      [matchPath("EUW1_1")]: riotMatch("EUW1_1", PUUID),
    });
    const app = asNext(createApp());
    await app.get(`/api/summoners/${PUUID}/matches`);
    await MatchListModel.updateMany({}, { $set: { updatedAt: new Date(0) } }, { timestamps: false });

    const get = mockRiot({
      ...soloIds(["EUW1_3", "EUW1_1"]),
      [matchPath("EUW1_3")]: riotMatch("EUW1_3", PUUID),
    });
    get.mockClear();
    const res = await app.get(`/api/summoners/${PUUID}/matches`);
    expect(res.body.data.matches).toHaveLength(2);
    expect(get.mock.calls.map(([, path]) => path).sort()).toEqual([...listPaths, matchPath("EUW1_3")].sort());
  });

  it("makes the all filter of Solo/Duo, Flex and Normal only, newest first", async () => {
    const queues = { solo: ["EUW1_9", "EUW1_4"], flex: ["EUW1_7"], normal: ["EUW1_8", "EUW1_2"] };
    const get = mockRiot({
      ...matchIdsRoutes(PUUID, queues),
      ...Object.fromEntries(
        Object.entries(queues).flatMap(([queue, ids]) =>
          ids.map((id) => [matchPath(id), riotMatch(id, PUUID, { queueId: QUEUE_IDS[queue as Queue] })]),
        ),
      ),
    });

    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/matches`);

    expect(res.body.data.matches.map((m: { matchId: string; queueId: number }) => [m.matchId, m.queueId])).toEqual([
      ["EUW1_9", 420],
      ["EUW1_8", 400],
      ["EUW1_7", 440],
      ["EUW1_4", 420],
      ["EUW1_2", 400],
    ]);
    // Riot is never asked for the matches of every queue: ARAM and Arena stay out.
    expect(get.mock.calls.map(([, path]) => path).filter((path) => path.includes("/ids?")).sort()).toEqual(listPaths);
    // Nothing is stored for "all": it is the three lists.
    expect((await MatchListModel.distinct("queue", { puuid: PUUID })).sort()).toEqual(["flex", "normal", "solo"]);
  });

  it("serves the 20 newest of the three queues, compared by match number rather than as text", async () => {
    // 15 matches per queue; "EUW1_100" is newer than "EUW1_99" though it sorts before it as text.
    const ids = (first: number) => Array.from({ length: 15 }, (_, i) => `EUW1_${first - 3 * i}`);
    const queues = { solo: ids(102), flex: ids(101), normal: ids(100) };
    mockRiot({
      ...matchIdsRoutes(PUUID, queues),
      ...Object.fromEntries(Object.values(queues).flat().map((id) => [matchPath(id), riotMatch(id, PUUID)])),
    });

    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/matches`);

    expect(res.body.data.matches.map((m: { matchId: string }) => m.matchId)).toEqual(Array.from({ length: 20 }, (_, i) => `EUW1_${102 - i}`));
  });

  it("filters by queue and caches each queue apart", async () => {
    const get = mockRiot({
      [matchIdsPath(PUUID, "flex")]: ["EUW1_9"],
      [matchPath("EUW1_9")]: riotMatch("EUW1_9", PUUID, { queueId: 440 }),
    });
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/matches?queue=flex`);
    expect(res.status).toBe(200);
    expect(res.body.data.matches[0].queueId).toBe(440);
    expect(get.mock.calls.map(([, path]) => path)).toEqual([matchIdsPath(PUUID, "flex"), matchPath("EUW1_9")]);
    await expect(MatchListModel.findOne({ puuid: PUUID, queue: "flex" })).resolves.not.toBeNull();
  });

  it("skips a listed match that Riot no longer serves", async () => {
    mockRiot({ ...soloIds(["EUW1_2", "EUW1_1"]), [matchPath("EUW1_1")]: riotMatch("EUW1_1", PUUID) });
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/matches`);
    expect(res.body.data.matches.map((m: { matchId: string }) => m.matchId)).toEqual(["EUW1_1"]);
  });

  it("fails as a whole when Riot is busy", async () => {
    mockRiot(soloIds(new AppError(503, "RIOT_RATE_LIMITED", "Riot API is busy, try again later")));
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/matches`);
    expect(res.status).toBe(503);
  });

  it("keeps the matches it received when another one fails, and asks only for that one next time", async () => {
    const routes: Record<string, unknown> = {
      ...soloIds(["EUW1_2", "EUW1_1"]),
      "/lol/match/v5/matches/EUW1_2": riotMatch("EUW1_2", PUUID),
      "/lol/match/v5/matches/EUW1_1": new AppError(503, "RIOT_RATE_LIMITED", "Riot API is busy, try again later"),
    };
    mockRiot(routes);
    const app = asNext(createApp());

    expect((await app.get(`/api/summoners/${PUUID}/matches`)).status).toBe(503);
    await expect(MatchModel.countDocuments()).resolves.toBe(1);

    const get = mockRiot({ ...routes, "/lol/match/v5/matches/EUW1_1": riotMatch("EUW1_1", PUUID) });
    // The spy is the same one as above: forget the calls of the first attempt.
    get.mockClear();
    expect((await app.get(`/api/summoners/${PUUID}/matches`)).body.data.matches).toHaveLength(2);
    // The list is still fresh: only the missing match is asked for.
    expect(get.mock.calls.map((call) => call[1]).filter((path) => path.startsWith("/lol/match/"))).toEqual(["/lol/match/v5/matches/EUW1_1"]);
  });

  describe("when Riot's answer for a match is not the expected one", () => {
    /** A match whose players have lost one field, as if Riot had renamed it. */
    const unreadable = (id: string, field: "goldEarned" | "totalMinionsKilled" = "goldEarned") => {
      const match = riotMatch(id, PUUID);
      for (const p of match.info.participants) delete (p as Partial<typeof p>)[field];
      return match;
    };
    beforeEach(() => {
      jest.spyOn(console, "error").mockImplementation(() => undefined);
    });

    it.each(["goldEarned", "totalMinionsKilled"] as const)("skips a match without %s, stores nothing of it, and lists the others", async (field) => {
      const routes = { ...soloIds(["EUW1_2", "EUW1_1"]), [matchPath("EUW1_1")]: riotMatch("EUW1_1", PUUID) };
      mockRiot({ ...routes, [matchPath("EUW1_2")]: unreadable("EUW1_2", field) });
      const app = asNext(createApp());
      const ids = async () => listed((await app.get(`/api/summoners/${PUUID}/matches`)).body);

      expect(await ids()).toEqual(["EUW1_1"]);
      await expect(MatchModel.distinct("matchId")).resolves.toEqual(["EUW1_1"]);

      // Once the answer can be read, the match comes back by itself.
      mockRiot({ ...routes, [matchPath("EUW1_2")]: riotMatch("EUW1_2", PUUID) });
      expect(await ids()).toEqual(["EUW1_2", "EUW1_1"]);
    });

    it("answers 502 rather than an empty list when no match can be read", async () => {
      mockRiot({ ...soloIds(["EUW1_1"]), [matchPath("EUW1_1")]: unreadable("EUW1_1") });
      const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/matches`);
      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe("RIOT_BAD_RESPONSE");
      await expect(MatchModel.countDocuments()).resolves.toBe(0);
    });

    it("does not take a match without players for a complete one", async () => {
      const empty = riotMatch("EUW1_1", PUUID);
      empty.info.participants = [];
      mockRiot({ [matchPath("EUW1_1")]: empty });
      expect((await asNext(createApp()).get("/api/matches/EUW1_1")).status).toBe(502);
      await expect(MatchModel.countDocuments()).resolves.toBe(0);
    });

    it("answers 502 for a single match, and for a list of IDs that is not one", async () => {
      mockRiot({ ...soloIds({ ids: [] }), [matchPath("EUW1_1")]: unreadable("EUW1_1") });
      const app = asNext(createApp());
      expect((await app.get("/api/matches/EUW1_1")).status).toBe(502);
      expect((await app.get(`/api/summoners/${PUUID}/matches`)).status).toBe(502);
      await expect(MatchListModel.countDocuments({ queue: "solo" })).resolves.toBe(0);
    });
  });

  it("adds the LP of a match only when the readings make it certain", async () => {
    await LpSnapshotModel.insertMany([
      { puuid: PUUID, queue: "solo", tier: "GOLD", division: "II", lp: 40, wins: 10, losses: 10, at: new Date(min(0)) },
      { puuid: PUUID, queue: "solo", tier: "GOLD", division: "II", lp: 61, wins: 11, losses: 10, at: new Date(min(60)) },
      // Two games between these two readings: no LP of its own for EUW1_3 or EUW1_4.
      { puuid: PUUID, queue: "solo", tier: "GOLD", division: "II", lp: 41, wins: 12, losses: 11, at: new Date(min(180)) },
    ]);
    mockRiot({
      ...soloIds(["EUW1_4", "EUW1_3", "EUW1_2"]),
      [matchPath("EUW1_4")]: riotMatch("EUW1_4", PUUID, { endedAt: min(150), win: false }),
      [matchPath("EUW1_3")]: riotMatch("EUW1_3", PUUID, { endedAt: min(110), win: true }),
      [matchPath("EUW1_2")]: riotMatch("EUW1_2", PUUID, { endedAt: min(30), win: true }),
    });

    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/matches`);
    const matches = res.body.data.matches as { matchId: string; lpChange?: number }[];
    const lp = Object.fromEntries(matches.map((m) => [m.matchId, m.lpChange]));
    expect(lp).toEqual({ EUW1_4: undefined, EUW1_3: undefined, EUW1_2: 21 });
    // The two games still have their LP together.
    expect(res.body.data.lpGroups).toEqual([
      { matchIds: ["EUW1_2"], lpChange: 21 },
      { matchIds: ["EUW1_3", "EUW1_4"], lpChange: -20 },
    ]);
  });

  describe("with a count", () => {
    const ids = (length: number) => Array.from({ length }, (_, i) => `EUW1_${length - i}`);
    const matches = (list: string[]) => Object.fromEntries(list.map((id) => [matchPath(id), riotMatch(id, PUUID)]));

    it("lists 20 matches unless more are asked for, and says when older ones exist", async () => {
      const all = ids(35);
      mockRiot({ ...soloIds(all), ...matches(all) });
      const app = asNext(createApp());

      const first = await app.get(`/api/summoners/${PUUID}/matches`);
      expect(listed(first.body)).toEqual(all.slice(0, 20));
      expect(first.body.data.hasMore).toBe(true);

      const more = await app.get(`/api/summoners/${PUUID}/matches?count=30`);
      expect(listed(more.body)).toEqual(all.slice(0, 30));
      expect(more.body.data.hasMore).toBe(true);

      const whole = await app.get(`/api/summoners/${PUUID}/matches?count=40`);
      expect(listed(whole.body)).toEqual(all);
      expect(whole.body.data.hasMore).toBe(false);
    });

    it("asks Riot only for the matches a longer list adds", async () => {
      const all = ids(35);
      const get = mockRiot({ ...soloIds(all), ...matches(all) });
      const app = asNext(createApp());
      await app.get(`/api/summoners/${PUUID}/matches`);
      get.mockClear();

      await app.get(`/api/summoners/${PUUID}/matches?count=30`);

      // The lists are in cache: ten matches, nothing else.
      expect(get.mock.calls.map(([, path]) => path)).toEqual(all.slice(20, 30).map(matchPath));
    });

    it("never asks Riot for more than 20 matches at once, and catches up call after call", async () => {
      const all = ids(70);
      const get = mockRiot({ ...soloIds(all), ...matches(all) });
      const app = asNext(createApp());

      const first = await app.get(`/api/summoners/${PUUID}/matches?queue=solo&count=100`);
      expect(listed(first.body)).toEqual(all.slice(0, 20));
      expect(first.body.data.hasMore).toBe(true);
      // The list of the queue and 20 matches.
      expect(get).toHaveBeenCalledTimes(21);

      const second = await app.get(`/api/summoners/${PUUID}/matches?queue=solo&count=100`);
      expect(listed(second.body)).toEqual(all.slice(0, 40));
      expect(get).toHaveBeenCalledTimes(41);
    });

    it("stops before the 21st match it lacks, wherever the stored ones are", async () => {
      const all = ids(70);
      const get = mockRiot({ ...soloIds(all), ...matches(all) });
      const app = asNext(createApp());
      // Two matches already in the database: one among the newest, one far down the list.
      await app.get(`/api/matches/${all[5]}`);
      await app.get(`/api/matches/${all[30]}`);
      get.mockClear();

      const res = await app.get(`/api/summoners/${PUUID}/matches?queue=solo&count=100`);

      // 20 new matches and the stored one among them; the stored one beyond the cut waits.
      expect(listed(res.body)).toEqual(all.slice(0, 21));
      expect(res.body.data.hasMore).toBe(true);
      expect(get).toHaveBeenCalledTimes(21);
    });

    it("keeps 100 IDs per queue, so that the all filter can list as many", async () => {
      const solo = Array.from({ length: 100 }, (_, i) => `EUW1_${300 - 2 * i}`);
      const flex = Array.from({ length: 100 }, (_, i) => `EUW1_${299 - 2 * i}`);
      mockRiot({ ...matchIdsRoutes(PUUID, { solo, flex }), ...matches(solo), ...matches(flex) });
      const app = asNext(createApp());
      // 20 new matches a call: the fifth call has them all.
      for (let call = 0; call < 4; call++) await app.get(`/api/summoners/${PUUID}/matches?count=100`);

      const res = await app.get(`/api/summoners/${PUUID}/matches?count=100`);

      expect(listed(res.body)).toEqual(Array.from({ length: 100 }, (_, i) => `EUW1_${300 - i}`));
      // Each queue has older matches, but a list stops at 100.
      expect(res.body.data.hasMore).toBe(false);
    });

    it.each(["0", "101", "1.5", "abc"])("answers 400 for a count of %s", async (count) => {
      expect((await asNext(createApp()).get(`/api/summoners/${PUUID}/matches?count=${count}`)).status).toBe(400);
    });
  });

  it("answers 404 for an unknown PUUID and 400 for an unknown queue", async () => {
    mockRiot({});
    const app = asNext(createApp());
    expect((await app.get(`/api/summoners/${PUUID}/matches`)).status).toBe(404);
    expect((await app.get(`/api/summoners/${PUUID}/matches?queue=aram`)).status).toBe(400);
  });
});

describe("GET /api/matches/:matchId", () => {
  it("fetches a match once and then serves it from the database", async () => {
    const get = mockRiot({ [matchPath("EUW1_5")]: riotMatch("EUW1_5", PUUID) });
    const app = asNext(createApp());
    expect((await app.get("/api/matches/EUW1_5")).body.data.matchId).toBe("EUW1_5");
    expect((await app.get("/api/matches/EUW1_5")).status).toBe(200);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("answers 404 for an unknown match and 400 for a malformed ID", async () => {
    mockRiot({});
    const app = asNext(createApp());
    const missing = await app.get("/api/matches/EUW1_404");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("MATCH_NOT_FOUND");
    expect((await app.get("/api/matches/KR_1")).status).toBe(400);
  });
});

describe("GET /api/matches/:matchId/ranks", () => {
  const leaguePath = (puuid: string) => `/lol/league/v4/entries/by-puuid/${puuid}`;
  const league = (queueType: string, tier: string, rank: string) => ({
    queueType,
    tier,
    rank,
    leaguePoints: 40,
    wins: 12,
    losses: 9,
    hotStreak: false,
  });
  type RanksBody = { data: { ranks: unknown[]; recordedAt: string } };
  const riot = riotMatch("EUW1_5", PUUID);
  const [, second, third, ...others] = riot.info.participants.map((p) => p.puuid);
  /** The match and the league entries of its players: the first Gold I, the second unranked, the third unknown to Riot. */
  const routes: Record<string, unknown> = {
    [matchPath("EUW1_5")]: riot,
    [leaguePath(PUUID)]: [league("RANKED_FLEX_SR", "SILVER", "II"), league("RANKED_SOLO_5x5", "GOLD", "I")],
    [leaguePath(second!)]: [],
    ...Object.fromEntries(others.map((puuid) => [leaguePath(puuid), [league("RANKED_SOLO_5x5", "PLATINUM", "IV")]])),
  };
  const expected = [
    { tier: "GOLD", division: "I" },
    null,
    null,
    ...others.map(() => ({ tier: "PLATINUM", division: "IV" })),
  ];

  it("reads the ranks of the ten players once, then serves them from the database", async () => {
    const get = mockRiot(routes);
    const app = asNext(createApp());

    const first = await app.get("/api/matches/EUW1_5/ranks");
    expect(first.status).toBe(200);
    const { data } = first.body as RanksBody;
    expect(data.ranks).toEqual(expected);
    expect(new Date(data.recordedAt).toISOString()).toBe(data.recordedAt);
    expect(Object.keys(data).sort()).toEqual(["ranks", "recordedAt"]);
    // The match and the ten players.
    expect(get).toHaveBeenCalledTimes(11);
    // Read through the ranked service: its cache and its LP readings are fed as usual.
    await expect(RankedModel.countDocuments()).resolves.toBe(9);
    await expect(LpSnapshotModel.countDocuments()).resolves.toBe(9);

    // For good: even once the ranked cache is stale, Riot is not asked again.
    await RankedModel.updateMany({}, { $set: { updatedAt: new Date(0) } }, { timestamps: false });
    const second = await app.get("/api/matches/EUW1_5/ranks");
    expect(second.body.data).toEqual(first.body.data);
    expect(get).toHaveBeenCalledTimes(11);
  });

  it("reads Flex ranks for a Flex match", async () => {
    mockRiot({ ...routes, [matchPath("EUW1_5")]: riotMatch("EUW1_5", PUUID, { queueId: 440 }) });
    const res = await asNext(createApp()).get("/api/matches/EUW1_5/ranks");
    expect(res.body.data.ranks).toEqual([{ tier: "SILVER", division: "II" }, ...others.map(() => null), null, null]);
  });

  it("gives the ranks with the match afterwards, in its detail and in the list, and not before", async () => {
    mockRiot({ ...routes, ...soloIds(["EUW1_5"]) });
    const app = asNext(createApp());

    const before = await app.get("/api/matches/EUW1_5");
    expect(before.body.data).not.toHaveProperty("ranks");
    expect(before.body.data).not.toHaveProperty("ranksAt");

    const { recordedAt } = ((await app.get("/api/matches/EUW1_5/ranks")).body as RanksBody).data;
    const detail = await app.get("/api/matches/EUW1_5");
    expect(detail.body.data).toMatchObject({ ranks: expected, ranksAt: recordedAt });
    const list = await app.get(`/api/summoners/${PUUID}/matches`);
    expect(list.body.data.matches[0]).toMatchObject({ matchId: "EUW1_5", ranks: expected, ranksAt: recordedAt });
  });

  it("keeps the first ranks stored when two requests come at once", async () => {
    mockRiot(routes);
    const app = asNext(createApp());
    const [a, b] = await Promise.all([app.get("/api/matches/EUW1_5/ranks"), app.get("/api/matches/EUW1_5/ranks")]);
    expect(a.status).toBe(200);
    expect(b.body.data).toEqual(a.body.data);
  });

  it("stores nothing when Riot fails for one player, and reads only what the ranked cache lacks next time", async () => {
    const busy = new AppError(503, "RIOT_RATE_LIMITED", "Riot API is busy, try again later");
    mockRiot({ ...routes, [leaguePath(PUUID)]: busy });
    const app = asNext(createApp());

    const failed = await app.get("/api/matches/EUW1_5/ranks");
    expect(failed.status).toBe(503);
    expect(failed.body.error.code).toBe("RIOT_RATE_LIMITED");
    const stored = await MatchModel.findOne({ matchId: "EUW1_5" }).lean().orFail();
    expect(stored).not.toHaveProperty("ranks");
    expect(stored).not.toHaveProperty("ranksAt");
    expect((await app.get("/api/matches/EUW1_5")).body.data).not.toHaveProperty("ranks");

    const get = mockRiot(routes);
    get.mockClear();
    const retried = await app.get("/api/matches/EUW1_5/ranks");
    expect(retried.body.data.ranks).toEqual(expected);
    // The player that failed, and the one Riot does not know: a 404 is never cached.
    expect(get.mock.calls.map(([, path]) => path).sort()).toEqual([leaguePath(PUUID), leaguePath(third!)].sort());
  });

  it("answers 404 for an unknown match and 400 for a malformed ID", async () => {
    const get = mockRiot({});
    const app = asNext(createApp());
    const missing = await app.get("/api/matches/EUW1_404/ranks");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("MATCH_NOT_FOUND");
    expect(get).toHaveBeenCalledTimes(1);
    expect((await app.get("/api/matches/KR_1/ranks")).status).toBe(400);
  });
});
