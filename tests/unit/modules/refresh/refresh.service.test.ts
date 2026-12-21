import { AppError } from "../../../../src/lib/errors";
import * as masteries from "../../../../src/modules/masteries/masteries.service";
import * as matches from "../../../../src/modules/matches/matches.service";
import * as ranked from "../../../../src/modules/ranked/ranked.service";
import { REFRESH_MIN_MS, refreshPlayer } from "../../../../src/modules/refresh/refresh.service";
import * as summoner from "../../../../src/modules/summoner/summoner.service";

jest.mock("../../../../src/modules/summoner/summoner.service");
jest.mock("../../../../src/modules/ranked/ranked.service");
jest.mock("../../../../src/modules/masteries/masteries.service");
jest.mock("../../../../src/modules/matches/matches.service");

const NOW = Date.UTC(2026, 11, 21, 12);
const order: string[] = [];

beforeEach(() => {
  order.length = 0;
  jest.mocked(summoner.getByPuuid).mockResolvedValue({ puuid: "p" } as never);
  jest.mocked(ranked.getRanked).mockResolvedValue({ solo: null } as never);
  jest.mocked(masteries.getMasteries).mockResolvedValue({ champions: [] } as never);
  jest.mocked(matches.getMatches).mockImplementation((_puuid, queue) => {
    order.push(queue);
    return Promise.resolve({ matches: [], updatedAt: new Date(NOW) });
  });
});

describe("refreshPlayer", () => {
  it("asks every service with the 2 min freshness and returns the header data", async () => {
    await expect(refreshPlayer("p", NOW)).resolves.toEqual({ summoner: { puuid: "p" }, ranked: { solo: null }, masteries: { champions: [] } });
    expect(summoner.getByPuuid).toHaveBeenCalledWith("p", NOW, REFRESH_MIN_MS);
    expect(ranked.getRanked).toHaveBeenCalledWith("p", NOW, REFRESH_MIN_MS);
    expect(masteries.getMasteries).toHaveBeenCalledWith("p", NOW, REFRESH_MIN_MS);
    expect(jest.mocked(matches.getMatches).mock.calls.every(([, , , maxAge]) => maxAge === REFRESH_MIN_MS)).toBe(true);
  });

  it("loads the all-queues list before the three queue lists", async () => {
    await refreshPlayer("p", NOW);
    expect(order[0]).toBe("all");
    expect(order.slice(1).sort()).toEqual(["flex", "normal", "solo"]);
  });

  it("stops after the profile for an unknown player", async () => {
    jest.mocked(summoner.getByPuuid).mockRejectedValue(new AppError(404, "SUMMONER_NOT_FOUND", "x"));
    await expect(refreshPlayer("p", NOW)).rejects.toMatchObject({ status: 404 });
    expect(ranked.getRanked).not.toHaveBeenCalled();
    expect(matches.getMatches).not.toHaveBeenCalled();
  });
});
