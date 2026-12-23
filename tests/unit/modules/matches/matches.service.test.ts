import { toMatch } from "../../../../src/modules/matches/matches.service";
import { matchIdParams, matchListQuery, queueQuery } from "../../../../src/modules/matches/matches.schema";
import { riotMatch } from "../../../helpers/riot-match";

const PUUID = "p".repeat(78);

describe("toMatch", () => {
  it("keeps the fields the app shows, under its own names", () => {
    const match = toMatch(riotMatch("EUW1_1", PUUID, { endedAt: Date.UTC(2026, 11, 21, 12) }));
    expect(match).toMatchObject({
      matchId: "EUW1_1",
      queueId: 420,
      durationSeconds: 1_800,
      endedAt: new Date(Date.UTC(2026, 11, 21, 12)),
      startedAt: new Date(Date.UTC(2026, 11, 21, 11, 30)),
      remake: false,
    });
    expect(match.participants).toHaveLength(10);
    expect(match.participants[0]).toEqual({
      puuid: PUUID,
      gameName: "Player pppp",
      tagLine: "EUW",
      profileIconId: 29,
      championId: 157,
      championName: "Yasuo",
      champLevel: 16,
      teamId: 100,
      position: "MIDDLE",
      win: true,
      kills: 8,
      deaths: 4,
      assists: 6,
      cs: 192,
      gold: 12_500,
      damageToChampions: 24_000,
      visionScore: 20,
      items: [3031, 6672, 3006, 0, 0, 0, 3340],
      summonerSpells: [4, 14],
      keystone: 8010,
      secondaryStyle: 8400,
    });
  });

  it("keeps no icon when Riot gives none", () => {
    const riot = riotMatch("EUW1_1", PUUID);
    delete riot.info.participants[0]!.profileIcon;
    expect(toMatch(riot).participants[0]!.profileIconId).toBeNull();
  });

  it("flags a remake", () => {
    expect(toMatch(riotMatch("EUW1_1", PUUID, { remake: true })).remake).toBe(true);
  });
});

describe("schemas", () => {
  it("defaults the queue filter to all and refuses unknown queues", () => {
    expect(queueQuery.parse({})).toEqual({ queue: "all" });
    expect(queueQuery.safeParse({ queue: "aram" }).success).toBe(false);
    expect(matchListQuery.safeParse({ queue: "aram" }).success).toBe(false);
  });

  it("lists 20 matches by default, and reads the count from the address as a number", () => {
    expect(matchListQuery.parse({})).toEqual({ queue: "all", count: 20 });
    expect(matchListQuery.parse({ queue: "flex", count: "30" })).toEqual({ queue: "flex", count: 30 });
  });

  it("accepts EUW match IDs only", () => {
    expect(matchIdParams.safeParse({ matchId: "EUW1_7212345678" }).success).toBe(true);
    expect(matchIdParams.safeParse({ matchId: "KR_1" }).success).toBe(false);
    expect(matchIdParams.safeParse({ matchId: "EUW1_1/../x" }).success).toBe(false);
  });
});
