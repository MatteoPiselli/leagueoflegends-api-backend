import { AppError, playerNotFound } from "../../../../src/lib/errors";
import * as repository from "../../../../src/modules/matches/matches.repository";
import { getMatchRanks, toMatch } from "../../../../src/modules/matches/matches.service";
import type { Match, MatchRank } from "../../../../src/modules/matches/matches.types";
import { getRanked } from "../../../../src/modules/ranked/ranked.service";
import type { Ranked, RankedEntry } from "../../../../src/modules/ranked/ranked.types";
import { mockRiot } from "../../../helpers/riot";
import { riotMatch } from "../../../helpers/riot-match";

jest.mock("../../../../src/modules/matches/matches.repository", () => ({
  findMatch: jest.fn(),
  insertMatches: jest.fn(),
  addRanks: jest.fn(),
}));
jest.mock("../../../../src/modules/ranked/ranked.service", () => ({ getRanked: jest.fn() }));

const NOW = Date.UTC(2026, 11, 24, 12);
const PUUID = "p".repeat(78);
const repo = jest.mocked(repository);
const ranked = jest.mocked(getRanked);

const entry = (queue: RankedEntry["queue"], tier: string, division: string): RankedEntry => ({
  queue,
  tier,
  division,
  lp: 10,
  wins: 5,
  losses: 5,
  hotStreak: false,
});
/** Gold I in Solo/Duo and Silver III in Flex. */
const both: Ranked = { solo: entry("solo", "GOLD", "I"), flex: entry("flex", "SILVER", "III"), updatedAt: new Date(NOW) };
const unranked: Ranked = { solo: null, flex: null, updatedAt: new Date(NOW) };
const gold: MatchRank = { tier: "GOLD", division: "I" };

const storedMatch = (queueId = 420): Match => toMatch(riotMatch("EUW1_1", PUUID, { queueId }));
/** The stored match, then the same with what `addRanks` was given: the database of these tests. */
function store(match: Match) {
  let stored = match;
  repo.findMatch.mockImplementation(() => Promise.resolve(stored));
  repo.addRanks.mockImplementation((_matchId, ranks, ranksAt) => {
    stored = { ...stored, ranks, ranksAt };
    return Promise.resolve();
  });
}

describe("getMatchRanks", () => {
  it("serves the ranks a match already has without reading any", async () => {
    const ranks = [gold, null, ...Array.from({ length: 8 }, () => gold)];
    store({ ...storedMatch(), ranks, ranksAt: new Date(NOW - 86_400_000) });
    const get = mockRiot({});

    await expect(getMatchRanks("EUW1_1", NOW)).resolves.toEqual({ ranks, recordedAt: new Date(NOW - 86_400_000) });
    expect(ranked).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(repo.addRanks).not.toHaveBeenCalled();
  });

  it("reads the Solo/Duo rank of each player, in their order, and keeps them with the match", async () => {
    const match = storedMatch();
    store(match);
    ranked.mockResolvedValue(both);

    const ranks = Array.from({ length: 10 }, () => gold);
    await expect(getMatchRanks("EUW1_1", NOW)).resolves.toEqual({ ranks, recordedAt: new Date(NOW) });
    expect(ranked.mock.calls.map(([puuid]) => puuid)).toEqual(match.participants.map((p) => p.puuid));
    expect(repo.addRanks).toHaveBeenCalledWith("EUW1_1", ranks, new Date(NOW));
  });

  it("reads Flex ranks for a Flex match, and Solo/Duo ranks for a normal one", async () => {
    ranked.mockResolvedValue(both);

    store(storedMatch(440));
    expect((await getMatchRanks("EUW1_1", NOW)).ranks[0]).toEqual({ tier: "SILVER", division: "III" });

    store(storedMatch(400));
    expect((await getMatchRanks("EUW1_1", NOW)).ranks[0]).toEqual(gold);
  });

  it("gives null to a player without a rank in the queue, and to one Riot no longer knows", async () => {
    const match = storedMatch();
    store(match);
    ranked.mockImplementation((puuid) => {
      if (puuid === match.participants[1]!.puuid) return Promise.resolve(unranked);
      if (puuid === match.participants[2]!.puuid) return Promise.reject(playerNotFound());
      return Promise.resolve(both);
    });

    const { ranks } = await getMatchRanks("EUW1_1", NOW);
    expect(ranks).toEqual([gold, null, null, ...Array.from({ length: 7 }, () => gold)]);
    expect(repo.addRanks).toHaveBeenCalledWith("EUW1_1", ranks, new Date(NOW));
  });

  it("keeps nothing when one read fails, after letting the others finish", async () => {
    const match = storedMatch();
    store(match);
    const busy = new AppError(503, "RIOT_RATE_LIMITED", "Riot API is busy, try again later");
    ranked.mockImplementation((puuid) => (puuid === match.participants[0]!.puuid ? Promise.reject(busy) : Promise.resolve(both)));

    await expect(getMatchRanks("EUW1_1", NOW)).rejects.toBe(busy);
    expect(ranked).toHaveBeenCalledTimes(10);
    expect(repo.addRanks).not.toHaveBeenCalled();
  });

  it("answers what is stored when another request wrote first", async () => {
    const match = storedMatch();
    const first = { ranks: Array.from({ length: 10 }, () => null), ranksAt: new Date(NOW - 1_000) };
    // Without ranks when read first, with those of the other request once ours are refused.
    repo.findMatch.mockResolvedValueOnce(match).mockResolvedValue({ ...match, ...first });
    repo.addRanks.mockResolvedValue();
    ranked.mockResolvedValue(both);

    await expect(getMatchRanks("EUW1_1", NOW)).resolves.toEqual({ ranks: first.ranks, recordedAt: first.ranksAt });
  });

  it("answers 404 for a match Riot does not know", async () => {
    repo.findMatch.mockResolvedValue(null);
    mockRiot({});

    await expect(getMatchRanks("EUW1_404", NOW)).rejects.toMatchObject({ status: 404, code: "MATCH_NOT_FOUND" });
    expect(ranked).not.toHaveBeenCalled();
  });
});
