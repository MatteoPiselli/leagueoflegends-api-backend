import { createApp } from "../../../src/create-app";
import { QUEUE_IDS, QUEUES } from "../../../src/modules/matches/matches.types";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";
import { matchIdsPath, matchIdsRoutes, mockRiot } from "../../helpers/riot";
import { riotMatch } from "../../helpers/riot-match";

useTestDatabase();

const PUUID = "p".repeat(78);

describe("GET /api/summoners/:puuid/champion-stats", () => {
  it("computes stats from the last Solo/Duo matches by default", async () => {
    const get = mockRiot({
      [matchIdsPath(PUUID, "solo")]: ["EUW1_2", "EUW1_1"],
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
    const get = mockRiot({ [matchIdsPath(PUUID, "normal")]: [] });
    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/champion-stats?queue=normal`);
    expect(res.body.data).toMatchObject({ queue: "normal", games: 0, champions: [] });
    expect(get.mock.calls[0]![1]).toBe(matchIdsPath(PUUID, "normal"));
  });

  it("computes stats over the last 40 matches of the three queues with the all filter", async () => {
    // 60 matches, the three queues in turn: the 40 newest count, whatever their queue.
    const ids = Array.from({ length: 60 }, (_, i) => `EUW1_${60 - i}`);
    const get = mockRiot({
      ...matchIdsRoutes(PUUID, Object.fromEntries(QUEUES.map((queue, q) => [queue, ids.filter((_, i) => i % 3 === q)]))),
      ...Object.fromEntries(ids.map((id, i) => [`/lol/match/v5/matches/${id}`, riotMatch(id, PUUID, { queueId: QUEUE_IDS[QUEUES[i % 3]!], win: i < 10 })])),
    });

    const res = await asNext(createApp()).get(`/api/summoners/${PUUID}/champion-stats?queue=all`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ queue: "all", games: 40, champions: [{ championName: "Yasuo", games: 40, wins: 10 }] });
    // The three lists and the 40 matches: the 20 older ones are not asked for.
    expect(get).toHaveBeenCalledTimes(43);
  });

  it("leaves the match list on the first 20 of them", async () => {
    const ids = Array.from({ length: 40 }, (_, i) => `EUW1_${40 - i}`);
    const get = mockRiot({
      ...matchIdsRoutes(PUUID, { solo: ids }),
      ...Object.fromEntries(ids.map((id) => [`/lol/match/v5/matches/${id}`, riotMatch(id, PUUID)])),
    });
    const app = asNext(createApp());

    const list = await app.get(`/api/summoners/${PUUID}/matches`);
    expect(list.body.data.matches).toHaveLength(20);
    expect(get).toHaveBeenCalledTimes(23);

    // The champion stats then ask Riot for the 20 older matches only.
    await app.get(`/api/summoners/${PUUID}/champion-stats?queue=all`);
    expect(get).toHaveBeenCalledTimes(43);
  });

  it("refuses unknown queues", async () => {
    expect((await asNext(createApp()).get(`/api/summoners/${PUUID}/champion-stats?queue=aram`)).status).toBe(400);
  });
});
