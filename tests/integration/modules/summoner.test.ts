import { createApp } from "../../../src/create-app";
import { SummonerModel } from "../../../src/modules/summoner/summoner.model";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";
import { mockRiot } from "../../helpers/riot";

useTestDatabase();

const PUUID = "p".repeat(78);
const riotAnswers = {
  "/riot/account/v1/accounts/by-riot-id/Hide%20on%20bush/KR1": { puuid: PUUID, gameName: "Hide on bush", tagLine: "KR1" },
  [`/riot/account/v1/accounts/by-puuid/${PUUID}`]: { puuid: PUUID, gameName: "Hide on bush", tagLine: "KR1" },
  [`/lol/summoner/v4/summoners/by-puuid/${PUUID}`]: { puuid: PUUID, profileIconId: 6, summonerLevel: 512 },
};
const expected = { puuid: PUUID, gameName: "Hide on bush", tagLine: "KR1", profileIconId: 6, summonerLevel: 512 };

describe("GET /api/summoners/by-riot-id/:gameName/:tagLine", () => {
  it("fetches the player from Riot, stores it, then serves it from the database", async () => {
    const get = mockRiot(riotAnswers);
    const app = asNext(createApp());

    const first = await app.get("/api/summoners/by-riot-id/Hide%20on%20bush/KR1");
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject(expected);
    expect(get).toHaveBeenCalledTimes(2);
    await expect(SummonerModel.countDocuments({ puuid: PUUID })).resolves.toBe(1);

    // Riot IDs are case-insensitive: another spelling hits the cache.
    const second = await app.get("/api/summoners/by-riot-id/hide%20ON%20bush/kr1");
    expect(second.status).toBe(200);
    expect(second.body.data).toMatchObject(expected);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("answers 404 for an unknown Riot ID", async () => {
    mockRiot({});
    const res = await asNext(createApp()).get("/api/summoners/by-riot-id/Nobody/EUW");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("SUMMONER_NOT_FOUND");
  });

  it("refuses a malformed Riot ID before calling Riot", async () => {
    const get = mockRiot(riotAnswers);
    const res = await asNext(createApp()).get("/api/summoners/by-riot-id/a%2Fb/TOOLONGTAG");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(get).not.toHaveBeenCalled();
  });

  it("never exposes database fields", async () => {
    mockRiot(riotAnswers);
    const res = await asNext(createApp()).get("/api/summoners/by-riot-id/Hide%20on%20bush/KR1");
    expect(Object.keys(res.body.data as object).sort()).toEqual(
      ["gameName", "profileIconId", "puuid", "summonerLevel", "tagLine", "updatedAt"].sort(),
    );
  });
});

describe("GET /api/summoners/:puuid", () => {
  it("returns the player by PUUID", async () => {
    mockRiot(riotAnswers);
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject(expected);
  });

  it("answers 502 and stores nothing when Riot leaves out the level", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockRiot({ ...riotAnswers, [`/lol/summoner/v4/summoners/by-puuid/${PUUID}`]: { puuid: PUUID, profileIconId: 6 } });
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}`);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("RIOT_BAD_RESPONSE");
    await expect(SummonerModel.countDocuments()).resolves.toBe(0);
  });

  it("refuses a malformed PUUID", async () => {
    const res = await asNext(createApp()).get("/api/summoners/not-a-puuid");
    expect(res.status).toBe(400);
  });
});
