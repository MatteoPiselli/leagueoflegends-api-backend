import { createApp } from "../../../src/create-app";
import { LpSnapshotModel, RankedModel } from "../../../src/modules/ranked/ranked.model";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";
import { mockRiot } from "../../helpers/riot";

useTestDatabase();

const PUUID = "p".repeat(78);
const PATH = `/lol/league/v4/entries/by-puuid/${PUUID}`;
const soloRiot = {
  queueType: "RANKED_SOLO_5x5",
  tier: "PLATINUM",
  rank: "IV",
  leaguePoints: 12,
  wins: 50,
  losses: 48,
  hotStreak: true,
  leagueId: "internal",
  puuid: PUUID,
};

describe("GET /api/summoners/:puuid/ranked", () => {
  it("fetches from Riot once, records an LP reading, then serves from the database", async () => {
    const get = mockRiot({ [PATH]: [soloRiot] });
    const app = asNext(createApp());

    const first = await app.get(`/api/summoners/${PUUID}/ranked`);
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({
      solo: { queue: "solo", tier: "PLATINUM", division: "IV", lp: 12, wins: 50, losses: 48, hotStreak: true },
      flex: null,
    });
    // Riot's internal fields (leagueId...) are not passed on.
    expect(first.body.data.solo).not.toHaveProperty("leagueId");

    const second = await app.get(`/api/summoners/${PUUID}/ranked`);
    expect(second.status).toBe(200);
    expect(get).toHaveBeenCalledTimes(1);

    await expect(RankedModel.countDocuments({ puuid: PUUID })).resolves.toBe(1);
    const snapshots = await LpSnapshotModel.find({ puuid: PUUID }).lean();
    expect(snapshots).toEqual([expect.objectContaining({ queue: "solo", tier: "PLATINUM", division: "IV", lp: 12, wins: 50, losses: 48 })]);
  });

  it("records a new reading on each Riot fetch and keeps one ranked document", async () => {
    mockRiot({ [PATH]: [soloRiot] });
    const app = asNext(createApp());
    await app.get(`/api/summoners/${PUUID}/ranked`);
    // Make the stored data stale.
    await RankedModel.updateOne({ puuid: PUUID }, { $set: { updatedAt: new Date(0) } }, { timestamps: false });
    await app.get(`/api/summoners/${PUUID}/ranked`);

    await expect(RankedModel.countDocuments({ puuid: PUUID })).resolves.toBe(1);
    await expect(LpSnapshotModel.countDocuments({ puuid: PUUID })).resolves.toBe(2);
  });

  it("answers 502 and stores nothing when Riot leaves out the LP", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockRiot({ [PATH]: [{ ...soloRiot, leaguePoints: undefined }] });
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/ranked`);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("RIOT_BAD_RESPONSE");
    await expect(RankedModel.countDocuments()).resolves.toBe(0);
    await expect(LpSnapshotModel.countDocuments()).resolves.toBe(0);
  });

  it("answers 404 for an unknown PUUID", async () => {
    mockRiot({});
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/ranked`);
    expect(res.status).toBe(404);
  });

  it("refuses a malformed PUUID", async () => {
    const get = mockRiot({});
    const res = await asNext(createApp()).get("/api/summoners/bad/ranked");
    expect(res.status).toBe(400);
    expect(get).not.toHaveBeenCalled();
  });
});
