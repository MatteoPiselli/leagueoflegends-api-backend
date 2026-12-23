import { createApp } from "../../../src/create-app";
import { MatchModel } from "../../../src/modules/matches/matches.model";
import { toMatch } from "../../../src/modules/matches/matches.service";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";
import { matchIdsRoutes, mockRiot } from "../../helpers/riot";
import { riotMatch } from "../../helpers/riot-match";

useTestDatabase();

const PUUID = "p".repeat(78);

describe("GET /api/summoners/:puuid/insights", () => {
  it("derives summary, roles, teammates and days from the last matches of every queue", async () => {
    const get = mockRiot({
      ...matchIdsRoutes(PUUID, { solo: ["EUW1_2"], flex: ["EUW1_1"] }),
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
    // The three queue lists and the two matches.
    expect(get).toHaveBeenCalledTimes(5);
  });

  it("reads a match stored before profile icons were kept, and takes the icon from another shared match", async () => {
    // As the database holds it today: participants without the field.
    const stored = toMatch(riotMatch("EUW1_2", PUUID, { endedAt: Date.UTC(2026, 11, 21, 18) }));
    await MatchModel.collection.insertOne({ ...stored, participants: stored.participants.map(({ profileIconId: _dropped, ...rest }) => rest) });
    const get = mockRiot({
      ...matchIdsRoutes(PUUID, { solo: ["EUW1_2", "EUW1_1"] }),
      "/lol/match/v5/matches/EUW1_1": riotMatch("EUW1_1", PUUID, { endedAt: Date.UTC(2026, 11, 21, 17) }),
    });

    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/insights`);

    expect(res.status).toBe(200);
    const mates = res.body.data.playedWith as { games: number; profileIconId: number | null }[];
    expect(mates.map((m) => [m.games, m.profileIconId])).toEqual([[2, 29], [2, 29], [2, 29], [2, 29]]);
    // The three lists and the one match the database did not have.
    expect(get).toHaveBeenCalledTimes(4);

    // Read again from the database: the icon was written with the new match.
    const again = await asNext(createApp()).get(`/api/summoners/${PUUID}/insights`);
    expect((again.body.data.playedWith as { profileIconId: number | null }[]).map((m) => m.profileIconId)).toEqual([29, 29, 29, 29]);
    expect(get).toHaveBeenCalledTimes(4);
  });

  it("counts teammates over 40 matches with the all filter, and the rest over 20", async () => {
    const ids = Array.from({ length: 40 }, (_, i) => `EUW1_${40 - i}`);
    mockRiot({
      ...matchIdsRoutes(PUUID, { solo: ids.slice(0, 20), normal: ids.slice(20) }),
      ...Object.fromEntries(ids.map((id, i) => [`/lol/match/v5/matches/${id}`, riotMatch(id, PUUID, { queueId: i < 20 ? 420 : 400 })])),
    });
    const app = asNext(createApp());

    type Counted = { summary: { games: number }; playedWithGames: number; playedWith: { games: number }[] };
    const all = (await app.get(`/api/summoners/${PUUID}/insights`)).body.data as Counted;
    expect(all.summary.games).toBe(20);
    expect(all.playedWithGames).toBe(40);
    expect(all.playedWith.map((m) => m.games)).toEqual([40, 40, 40, 40]);

    const solo = (await app.get(`/api/summoners/${PUUID}/insights?queue=solo`)).body.data as Counted;
    expect(solo.playedWithGames).toBe(20);
    expect(solo.playedWith.map((m) => m.games)).toEqual([20, 20, 20, 20]);
  });

  it("gives a teammate the icon of their newest stored match, whatever the queue of the view", async () => {
    const ally = "other0".padEnd(78, "x");
    const withIcon = (id: string, queueId: number, endedAt: number, profileIcon: number) => {
      const match = riotMatch(id, PUUID, { queueId, endedAt });
      match.info.participants.find((p) => p.puuid === ally)!.profileIcon = profileIcon;
      return match;
    };
    // The Normal games are older than the Solo/Duo one, where the ally wears a newer icon.
    mockRiot({
      ...matchIdsRoutes(PUUID, { solo: ["EUW1_9"], normal: ["EUW1_2", "EUW1_1"] }),
      "/lol/match/v5/matches/EUW1_9": withIcon("EUW1_9", 420, Date.UTC(2026, 11, 22), 5000),
      "/lol/match/v5/matches/EUW1_2": withIcon("EUW1_2", 400, Date.UTC(2026, 11, 2), 7),
      "/lol/match/v5/matches/EUW1_1": withIcon("EUW1_1", 400, Date.UTC(2026, 11, 1), 7),
    });
    const app = asNext(createApp());
    const iconOf = async (queue: string) => {
      const mates = (await app.get(`/api/summoners/${PUUID}/insights?queue=${queue}`)).body.data.playedWith as { puuid: string; profileIconId: number }[];
      return mates.find((m) => m.puuid === ally)?.profileIconId;
    };

    // Alone, the Normal view only knows the old icon.
    await expect(iconOf("normal")).resolves.toBe(7);
    // Once the Solo/Duo match is stored, every view shows the newest one.
    await expect(iconOf("all")).resolves.toBe(5000);
    await expect(iconOf("normal")).resolves.toBe(5000);
  });

  it("refuses an unknown queue", async () => {
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/insights?queue=aram`);
    expect(res.status).toBe(400);
  });
});
