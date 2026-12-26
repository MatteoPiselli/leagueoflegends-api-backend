import * as repository from "../../../../src/modules/masteries/masteries.repository";
import { getMasteries, MASTERIES_CACHE_MS, toMastery } from "../../../../src/modules/masteries/masteries.service";
import type { RiotMastery } from "../../../../src/modules/masteries/masteries.riot";
import type { Mastery } from "../../../../src/modules/masteries/masteries.types";
import { mockRiot } from "../../../helpers/riot";

jest.mock("../../../../src/modules/masteries/masteries.repository", () => ({
  find: jest.fn(),
  save: jest.fn((_puuid: string, champions: Mastery[]) => Promise.resolve({ champions, updatedAt: new Date() })),
}));

const NOW = Date.UTC(2026, 11, 21, 12);
const PUUID = "p".repeat(78);
const PATH = `/lol/champion-mastery/v4/champion-masteries/by-puuid/${PUUID}/top?count=3`;
const repo = jest.mocked(repository);

const riotMastery = (championId: number): RiotMastery => ({
  championId,
  championLevel: 12,
  championPoints: 150_000 - championId,
  lastPlayTime: NOW - 1_000,
});

describe("toMastery", () => {
  it("renames Riot's fields and turns the timestamp into a date", () => {
    expect(toMastery(riotMastery(157))).toEqual({
      championId: 157,
      level: 12,
      points: 149_843,
      lastPlayedAt: new Date(NOW - 1_000),
    });
  });
});

describe("getMasteries", () => {
  it("serves a top 3 stored less than 1 h ago without calling Riot", async () => {
    repo.find.mockResolvedValue({ champions: [], updatedAt: new Date(NOW - MASTERIES_CACHE_MS + 1) });
    const get = mockRiot({});
    await getMasteries(PUUID, NOW);
    expect(get).not.toHaveBeenCalled();
  });

  it("asks Riot for the top 3 and stores at most 3 champions", async () => {
    repo.find.mockResolvedValue({ champions: [], updatedAt: new Date(NOW - MASTERIES_CACHE_MS) });
    mockRiot({ [PATH]: [1, 2, 3, 4].map(riotMastery) });

    const masteries = await getMasteries(PUUID, NOW);
    expect(masteries.champions.map((c) => c.championId)).toEqual([1, 2, 3]);
  });

  it("answers 404 for a PUUID Riot does not know", async () => {
    repo.find.mockResolvedValue(null);
    mockRiot({});
    await expect(getMasteries(PUUID, NOW)).rejects.toMatchObject({ status: 404, code: "SUMMONER_NOT_FOUND" });
  });
});
