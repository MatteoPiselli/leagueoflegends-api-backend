import { AppError } from "../../../../src/lib/errors";
import * as repository from "../../../../src/modules/ranked/ranked.repository";
import { getRanked, RANKED_CACHE_MS, toEntries } from "../../../../src/modules/ranked/ranked.service";
import { riotLeagueEntries, type RiotLeagueEntry } from "../../../../src/modules/ranked/ranked.riot";
import type { RankedEntry } from "../../../../src/modules/ranked/ranked.types";
import { mockRiot } from "../../../helpers/riot";

jest.mock("../../../../src/modules/ranked/ranked.repository", () => ({
  find: jest.fn(),
  save: jest.fn((_puuid: string, entries: RankedEntry[], at: Date) => Promise.resolve({ entries, updatedAt: at })),
}));

const NOW = Date.UTC(2026, 11, 21, 12);
const PUUID = "p".repeat(78);
const PATH = `/lol/league/v4/entries/by-puuid/${PUUID}`;
const repo = jest.mocked(repository);

const riotEntry = (queueType: RiotLeagueEntry["queueType"], extra: Partial<RiotLeagueEntry> = {}): RiotLeagueEntry => ({
  queueType,
  tier: "GOLD",
  rank: "II",
  leaguePoints: 45,
  wins: 30,
  losses: 25,
  hotStreak: false,
  ...extra,
});

const solo: RankedEntry = { queue: "solo", tier: "GOLD", division: "II", lp: 45, wins: 30, losses: 25, hotStreak: false };

describe("toEntries", () => {
  it("keeps Solo/Duo and Flex under short names", () => {
    expect(toEntries([riotEntry("RANKED_SOLO_5x5"), riotEntry("RANKED_FLEX_SR", { tier: "SILVER" })])).toEqual([
      solo,
      { ...solo, queue: "flex", tier: "SILVER" },
    ]);
  });

  it("drops other queues, even when their entries look different", () => {
    const arena = { queueType: "CHERRY", wins: 3, losses: 1 };
    expect(toEntries(riotLeagueEntries.parse([arena, riotEntry("RANKED_SOLO_5x5")]))).toEqual([solo]);
  });
});

describe("getRanked", () => {
  it("serves data stored less than 10 min ago without calling Riot", async () => {
    repo.find.mockResolvedValue({ entries: [solo], updatedAt: new Date(NOW - RANKED_CACHE_MS + 1) });
    const get = mockRiot({});

    await expect(getRanked(PUUID, NOW)).resolves.toMatchObject({ solo, flex: null });
    expect(get).not.toHaveBeenCalled();
  });

  it("fetches stale data from Riot and saves it with the fetch time", async () => {
    repo.find.mockResolvedValue({ entries: [], updatedAt: new Date(NOW - RANKED_CACHE_MS) });
    mockRiot({ [PATH]: [riotEntry("RANKED_SOLO_5x5")] });

    await expect(getRanked(PUUID, NOW)).resolves.toEqual({ solo, flex: null, updatedAt: new Date(NOW) });
    expect(repo.save).toHaveBeenCalledWith(PUUID, [solo], new Date(NOW));
  });

  it("returns null for both queues when the player is unranked", async () => {
    repo.find.mockResolvedValue(null);
    mockRiot({ [PATH]: [] });
    await expect(getRanked(PUUID, NOW)).resolves.toMatchObject({ solo: null, flex: null });
  });

  it("answers 404 for a PUUID Riot does not know", async () => {
    repo.find.mockResolvedValue(null);
    mockRiot({});
    const error = await getRanked(PUUID, NOW).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ status: 404, code: "SUMMONER_NOT_FOUND" });
  });
});
