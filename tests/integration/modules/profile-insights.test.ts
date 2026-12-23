import { createApp } from "../../../src/create-app";
import { MatchModel } from "../../../src/modules/matches/matches.model";
import { toMatch } from "../../../src/modules/matches/matches.service";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";
import { mockRiot } from "../../helpers/riot";
import { riotMatch } from "../../helpers/riot-match";

useTestDatabase();

const PUUID = "p".repeat(78);
// 40 IDs are kept for every queue together, 20 for one queue.
const idsPath = (queue = "") => `/lol/match/v5/matches/by-puuid/${PUUID}/ids?start=0&count=${queue ? 20 : 40}${queue}`;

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

  it("reads a match stored before profile icons were kept, and takes the icon from another shared match", async () => {
    // As the database holds it today: participants without the field.
    const stored = toMatch(riotMatch("EUW1_2", PUUID, { endedAt: Date.UTC(2026, 11, 21, 18) }));
    await MatchModel.collection.insertOne({ ...stored, participants: stored.participants.map(({ profileIconId: _dropped, ...rest }) => rest) });
    const get = mockRiot({
      [idsPath()]: ["EUW1_2", "EUW1_1"],
      "/lol/match/v5/matches/EUW1_1": riotMatch("EUW1_1", PUUID, { endedAt: Date.UTC(2026, 11, 21, 17) }),
    });

    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/insights`);

    expect(res.status).toBe(200);
    const mates = res.body.data.playedWith as { games: number; profileIconId: number | null }[];
    expect(mates.map((m) => [m.games, m.profileIconId])).toEqual([[2, 29], [2, 29], [2, 29], [2, 29]]);
    // The list and the one match the database did not have.
    expect(get).toHaveBeenCalledTimes(2);

    // Read again from the database: the icon was written with the new match.
    const again = await asNext(createApp()).get(`/api/summoners/${PUUID}/insights`);
    expect((again.body.data.playedWith as { profileIconId: number | null }[]).map((m) => m.profileIconId)).toEqual([29, 29, 29, 29]);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("refuses an unknown queue", async () => {
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/insights?queue=aram`);
    expect(res.status).toBe(400);
  });
});
