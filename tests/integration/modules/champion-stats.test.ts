import { createApp } from "../../../src/create-app";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";
import { mockRiot } from "../../helpers/riot";
import { riotMatch } from "../../helpers/riot-match";

useTestDatabase();

const PUUID = "p".repeat(78);
const idsPath = (queueId: number) => `/lol/match/v5/matches/by-puuid/${PUUID}/ids?start=0&count=20&queue=${queueId}`;

describe("GET /api/summoners/:puuid/champion-stats", () => {
  it("computes stats from the last Solo/Duo matches by default", async () => {
    const get = mockRiot({
      [idsPath(420)]: ["EUW1_2", "EUW1_1"],
      "/lol/match/v5/matches/EUW1_2": riotMatch("EUW1_2", PUUID, { win: true }),
      "/lol/match/v5/matches/EUW1_1": riotMatch("EUW1_1", PUUID, { win: false }),
    });

    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/champion-stats`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      queue: "solo",
      games: 2,
      champions: [{ championId: 157, championName: "Yasuo", games: 2, wins: 1, losses: 1, winrate: 50 }],
    });
    // The list and the two matches: nothing more.
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("uses the requested queue", async () => {
    const get = mockRiot({ [idsPath(400)]: [] });
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/champion-stats?queue=normal`);
    expect(res.body.data).toMatchObject({ queue: "normal", games: 0, champions: [] });
    expect(get.mock.calls[0]![1]).toBe(idsPath(400));
  });

  it("refuses the all filter and unknown queues", async () => {
    const app = asNext(createApp());
    expect((await app.get(`/api/summoners/${PUUID}/champion-stats?queue=all`)).status).toBe(400);
    expect((await app.get(`/api/summoners/${PUUID}/champion-stats?queue=aram`)).status).toBe(400);
  });
});
