import { createApp } from "../../../src/create-app";
import { MasteriesModel } from "../../../src/modules/masteries/masteries.model";
import { MatchListModel, MatchModel } from "../../../src/modules/matches/matches.model";
import { LpSnapshotModel, RankedModel } from "../../../src/modules/ranked/ranked.model";
import { SummonerModel } from "../../../src/modules/summoner/summoner.model";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";
import { mockRiot } from "../../helpers/riot";
import { riotMatch } from "../../helpers/riot-match";

useTestDatabase();

const PUUID = "p".repeat(78);
// 40 IDs are kept for every queue together, 20 for one queue.
const idsPath = (queue = "") => `/lol/match/v5/matches/by-puuid/${PUUID}/ids?start=0&count=${queue ? 20 : 40}${queue}`;
const riotAnswers = {
  [`/riot/account/v1/accounts/by-puuid/${PUUID}`]: { puuid: PUUID, gameName: "Hide on bush", tagLine: "KR1" },
  [`/lol/summoner/v4/summoners/by-puuid/${PUUID}`]: { puuid: PUUID, profileIconId: 6, summonerLevel: 512 },
  [`/lol/league/v4/entries/by-puuid/${PUUID}`]: [
    { queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "I", leaguePoints: 40, wins: 10, losses: 8, hotStreak: false },
  ],
  [`/lol/champion-mastery/v4/champion-masteries/by-puuid/${PUUID}/top?count=3`]: [
    { championId: 1, championLevel: 7, championPoints: 1000, lastPlayTime: Date.UTC(2026, 11, 20) },
  ],
  [idsPath()]: ["EUW1_1"],
  [idsPath("&queue=420")]: ["EUW1_1"],
  [idsPath("&queue=440")]: [],
  [idsPath("&queue=400")]: [],
  "/lol/match/v5/matches/EUW1_1": riotMatch("EUW1_1", PUUID, { queueId: 420 }),
};
const allStale = { $set: { updatedAt: new Date(Date.now() - 3 * 60_000) } };
const ageEverything = () =>
  Promise.all(
    [SummonerModel, RankedModel, MasteriesModel, MatchListModel].map((model) =>
      (model as typeof SummonerModel).updateMany({}, allStale, { timestamps: false }),
    ),
  );

describe("POST /api/summoners/:puuid/refresh", () => {
  it("fetches every piece of the player and stores it", async () => {
    const get = mockRiot(riotAnswers);
    const res = await asNext(createApp()).post(`/api/summoners/${PUUID}/refresh`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      summoner: { puuid: PUUID, gameName: "Hide on bush", summonerLevel: 512 },
      ranked: { solo: { tier: "GOLD", lp: 40 }, flex: null },
      masteries: { champions: [{ championId: 1 }] },
    });
    // Profile (2), ranked, masteries, 4 match lists, 1 match: the match is fetched once.
    expect(get).toHaveBeenCalledTimes(9);
    await expect(MatchListModel.countDocuments({ puuid: PUUID })).resolves.toBe(4);
    await expect(MatchModel.countDocuments()).resolves.toBe(1);
  });

  it("asks Riot again after 2 min, though the usual caches would still be fresh", async () => {
    const get = mockRiot(riotAnswers);
    const app = asNext(createApp());
    await app.post(`/api/summoners/${PUUID}/refresh`);
    await ageEverything();
    get.mockClear();

    await app.post(`/api/summoners/${PUUID}/refresh`);
    // Everything is asked again, except the stored match detail.
    expect(get).toHaveBeenCalledTimes(8);
    await expect(LpSnapshotModel.countDocuments({ puuid: PUUID })).resolves.toBe(2);
  });

  it("calls Riot again only after 2 min for the same player", async () => {
    const get = mockRiot(riotAnswers);
    const app = asNext(createApp());
    await app.post(`/api/summoners/${PUUID}/refresh`);
    get.mockClear();

    const again = await app.post(`/api/summoners/${PUUID}/refresh`);
    expect(again.status).toBe(200);
    expect(again.body.data.summoner.puuid).toBe(PUUID);
    expect(get).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown PUUID, without the other calls", async () => {
    const get = mockRiot({});
    const res = await asNext(createApp()).post(`/api/summoners/${PUUID}/refresh`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("SUMMONER_NOT_FOUND");
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("refuses a malformed PUUID and GET", async () => {
    const app = asNext(createApp());
    expect((await app.post("/api/summoners/bad/refresh")).status).toBe(400);
    expect((await app.get(`/api/summoners/${PUUID}/refresh`)).status).toBe(404);
  });
});
