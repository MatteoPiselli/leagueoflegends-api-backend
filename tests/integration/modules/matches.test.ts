import { AppError } from "../../../src/lib/errors";
import { createApp } from "../../../src/create-app";
import { MatchListModel, MatchModel } from "../../../src/modules/matches/matches.model";
import { type Queue, QUEUE_IDS } from "../../../src/modules/matches/matches.types";
import { LpSnapshotModel } from "../../../src/modules/ranked/ranked.model";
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

  it("adds the LP of a match only when the readings make it certain", async () => {
    await LpSnapshotModel.insertMany([
      { puuid: PUUID, queue: "solo", tier: "GOLD", division: "II", lp: 40, wins: 10, losses: 10, at: new Date(min(0)) },
      { puuid: PUUID, queue: "solo", tier: "GOLD", division: "II", lp: 61, wins: 11, losses: 10, at: new Date(min(60)) },
      // Two games between these two readings: no LP for EUW1_3 or EUW1_4.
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
