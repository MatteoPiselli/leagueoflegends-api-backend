import { createApp } from "../../../src/create-app";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";
import { mockRiot } from "../../helpers/riot";
import { riotMatch } from "../../helpers/riot-match";

useTestDatabase();

const PUUID = "p".repeat(78);
const idsPath = (queue = "") => `/lol/match/v5/matches/by-puuid/${PUUID}/ids?start=0&count=20${queue}`;

describe("GET /api/summoners/:puuid/insights", () => {
  it("derives summary, roles, teammates and days from the last matches of every queue", async () => {
    const get = mockRiot({
      [idsPath()]: ["EUW1_2", "EUW1_1"],
      "/lol/match/v5/matches/EUW1_2": riotMatch("EUW1_2", PUUID, { win: true, endedAt: Date.UTC(2026, 11, 21, 18) }),
      "/lol/match/v5/matches/EUW1_1": riotMatch("EUW1_1", PUUID, { win: true, queueId: 440, endedAt: Date.UTC(2026, 11, 21, 17) }),
    });

    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/insights`);
    expect(res.status).toBe(200);
    const data = res.body.data as {
      queue: string;
      summary: { games: number; streak: unknown };
      byRole: { role: string }[];
      playedWith: { games: number }[];
      byDay: { date: string; wins: number }[];
    };
    expect(data.queue).toBe("all");
    expect(data.summary).toMatchObject({ games: 2, streak: { result: "win", count: 2 } });
    expect(data.byRole.map((r) => r.role)).toEqual(["MIDDLE"]);
    // The fixture uses the same four allies in both games.
    expect(data.playedWith).toHaveLength(4);
    expect(data.byDay).toEqual([{ date: "2026-12-21", wins: 2, losses: 0, matchIds: ["EUW1_2", "EUW1_1"] }]);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("refuses an unknown queue", async () => {
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/insights?queue=aram`);
    expect(res.status).toBe(400);
  });
});
