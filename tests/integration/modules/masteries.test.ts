import { createApp } from "../../../src/create-app";
import { MasteriesModel } from "../../../src/modules/masteries/masteries.model";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";
import { mockRiot } from "../../helpers/riot";

useTestDatabase();

const PUUID = "p".repeat(78);
const PATH = `/lol/champion-mastery/v4/champion-masteries/by-puuid/${PUUID}/top?count=3`;
const riotMastery = (championId: number) => ({
  puuid: PUUID,
  championId,
  championLevel: 10,
  championPoints: 100_000 - championId,
  lastPlayTime: Date.UTC(2026, 11, 20),
  markRequiredForNextLevel: 2,
});

describe("GET /api/summoners/:puuid/masteries", () => {
  it("fetches the top 3 from Riot once, then serves it from the database", async () => {
    const get = mockRiot({ [PATH]: [1, 2, 3].map(riotMastery) });
    const app = asNext(createApp());

    const first = await app.get(`/api/summoners/${PUUID}/masteries`);
    expect(first.status).toBe(200);
    expect(first.body.data.champions).toEqual([1, 2, 3].map((championId) => ({
      championId,
      level: 10,
      points: 100_000 - championId,
      lastPlayedAt: "2026-12-20T00:00:00.000Z",
    })));

    await app.get(`/api/summoners/${PUUID}/masteries`);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("replaces the whole top 3 when it is refreshed", async () => {
    mockRiot({ [PATH]: [1, 2, 3].map(riotMastery) });
    const app = asNext(createApp());
    await app.get(`/api/summoners/${PUUID}/masteries`);
    await MasteriesModel.updateOne({ puuid: PUUID }, { $set: { updatedAt: new Date(0) } }, { timestamps: false });

    mockRiot({ [PATH]: [4, 2].map(riotMastery) });
    const res = await app.get(`/api/summoners/${PUUID}/masteries`);
    expect(res.body.data.champions.map((c: { championId: number }) => c.championId)).toEqual([4, 2]);
    await expect(MasteriesModel.countDocuments({ puuid: PUUID })).resolves.toBe(1);
  });

  it("answers 502 and stores nothing when Riot leaves out the points", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockRiot({ [PATH]: [{ ...riotMastery(1), championPoints: undefined }] });
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/masteries`);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("RIOT_BAD_RESPONSE");
    await expect(MasteriesModel.countDocuments()).resolves.toBe(0);
  });

  it("answers 404 for an unknown PUUID and 400 for a malformed one", async () => {
    mockRiot({});
    const app = asNext(createApp());
    expect((await app.get(`/api/summoners/${PUUID}/masteries`)).status).toBe(404);
    expect((await app.get("/api/summoners/bad/masteries")).status).toBe(400);
  });
});
