import { toMatch } from "../../../../src/modules/matches/matches.service";
import { gameStats, groupBy, playedGames } from "../../../../src/modules/matches/played-games";
import { riotMatch } from "../../../helpers/riot-match";

const PUUID = "p".repeat(78);

describe("playedGames", () => {
  it("keeps the player's line and leaves out remakes and foreign matches", () => {
    const games = playedGames(PUUID, [
      toMatch(riotMatch("EUW1_1", PUUID)),
      toMatch(riotMatch("EUW1_2", PUUID, { remake: true })),
      toMatch(riotMatch("EUW1_3", "q".repeat(78))),
    ]);
    expect(games.map((g) => g.match.matchId)).toEqual(["EUW1_1"]);
    expect(games[0]!.me.puuid).toBe(PUUID);
  });
});

describe("gameStats", () => {
  it("gives zeros for no games", () => {
    expect(gameStats([])).toEqual({
      games: 0,
      wins: 0,
      losses: 0,
      winrate: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      kda: null,
      csPerMinute: 0,
    });
  });
});

describe("groupBy", () => {
  it("groups in first-seen order", () => {
    const games = playedGames(PUUID, ["EUW1_1", "EUW1_2", "EUW1_3"].map((id, i) => toMatch(riotMatch(id, PUUID, { win: i !== 1 }))));
    const groups = groupBy(games, (g) => g.me.win);
    expect([...groups.keys()]).toEqual([true, false]);
    expect(groups.get(true)).toHaveLength(2);
  });
});
