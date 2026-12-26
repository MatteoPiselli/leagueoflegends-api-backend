import { AppError } from "../../../../src/lib/errors";
import * as repository from "../../../../src/modules/summoner/summoner.repository";
import { getByPuuid, getByRiotId, SUMMONER_CACHE_MS } from "../../../../src/modules/summoner/summoner.service";
import type { Summoner } from "../../../../src/modules/summoner/summoner.types";
import { mockRiot } from "../../../helpers/riot";

jest.mock("../../../../src/modules/summoner/summoner.repository", () => ({
  findByRiotId: jest.fn(),
  findByPuuid: jest.fn(),
  save: jest.fn((s: Omit<Summoner, "updatedAt">) => Promise.resolve({ ...s, updatedAt: new Date(NOW) })),
}));

const NOW = Date.UTC(2026, 11, 21, 12);
const PUUID = "p".repeat(78);
const ACCOUNT_PATH = "/riot/account/v1/accounts/by-riot-id/faker/kr1";
const SUMMONER_PATH = `/lol/summoner/v4/summoners/by-puuid/${PUUID}`;
const repo = jest.mocked(repository);

const stored = (ageMs: number): Summoner => ({
  puuid: PUUID,
  gameName: "Faker",
  tagLine: "KR1",
  profileIconId: 1,
  summonerLevel: 100,
  updatedAt: new Date(NOW - ageMs),
});

const riotAnswers = {
  [ACCOUNT_PATH]: { puuid: PUUID, gameName: "Faker", tagLine: "KR1" },
  [SUMMONER_PATH]: { puuid: PUUID, profileIconId: 6, summonerLevel: 512 },
};

describe("getByRiotId", () => {
  it("serves a player stored less than 24 h ago without calling Riot", async () => {
    repo.findByRiotId.mockResolvedValue(stored(SUMMONER_CACHE_MS - 1));
    const get = mockRiot(riotAnswers);

    await expect(getByRiotId("faker", "kr1", NOW)).resolves.toMatchObject({ summonerLevel: 100 });
    expect(get).not.toHaveBeenCalled();
  });

  it("refreshes a stale player from Riot and keeps Riot's spelling", async () => {
    repo.findByRiotId.mockResolvedValue(stored(SUMMONER_CACHE_MS));
    mockRiot(riotAnswers);

    const summoner = await getByRiotId("faker", "kr1", NOW);
    expect(repo.save).toHaveBeenCalledWith({
      puuid: PUUID,
      gameName: "Faker",
      tagLine: "KR1",
      profileIconId: 6,
      summonerLevel: 512,
    });
    expect(summoner.summonerLevel).toBe(512);
  });

  it("answers 404 when Riot knows no such Riot ID", async () => {
    repo.findByRiotId.mockResolvedValue(null);
    mockRiot({});

    const error = await getByRiotId("nobody", "euw", NOW).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ status: 404, code: "SUMMONER_NOT_FOUND" });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("answers 404 when the account has no EUW profile", async () => {
    repo.findByRiotId.mockResolvedValue(null);
    mockRiot({ [ACCOUNT_PATH]: riotAnswers[ACCOUNT_PATH] });

    await expect(getByRiotId("faker", "kr1", NOW)).rejects.toMatchObject({ status: 404 });
  });

  it("lets other Riot errors through", async () => {
    repo.findByRiotId.mockResolvedValue(null);
    const busy = new AppError(503, "RIOT_RATE_LIMITED", "busy");
    mockRiot({ [ACCOUNT_PATH]: busy });

    await expect(getByRiotId("faker", "kr1", NOW)).rejects.toBe(busy);
  });
});

describe("getByPuuid", () => {
  it("serves a fresh player from the database", async () => {
    repo.findByPuuid.mockResolvedValue(stored(0));
    const get = mockRiot({});
    await getByPuuid(PUUID, NOW);
    expect(get).not.toHaveBeenCalled();
  });

  it("refreshes a stale player from Riot", async () => {
    repo.findByPuuid.mockResolvedValue(stored(SUMMONER_CACHE_MS));
    mockRiot({
      [`/riot/account/v1/accounts/by-puuid/${PUUID}`]: riotAnswers[ACCOUNT_PATH],
      [SUMMONER_PATH]: riotAnswers[SUMMONER_PATH],
    });
    await expect(getByPuuid(PUUID, NOW)).resolves.toMatchObject({ summonerLevel: 512 });
  });
});
