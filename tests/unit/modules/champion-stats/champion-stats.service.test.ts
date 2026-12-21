import { computeChampionStats } from "../../../../src/modules/champion-stats/champion-stats.service";
import { toMatch } from "../../../../src/modules/matches/matches.service";
import { riotMatch, riotParticipant } from "../../../helpers/riot-match";

const PUUID = "p".repeat(78);

/** A 30-minute match where the player plays `championId` with the given stats. */
function game(id: string, championId: number, win: boolean, kills: number, deaths: number, assists: number, remake = false) {
  const riot = riotMatch(id, PUUID, { win, remake });
  riot.info.participants[0] = riotParticipant(PUUID, {
    championId,
    championName: `Champ${championId}`,
    win,
    kills,
    deaths,
    assists,
    totalMinionsKilled: 210,
    neutralMinionsKilled: 0,
    gameEndedInEarlySurrender: remake,
  });
  return toMatch(riot);
}

describe("computeChampionStats", () => {
  it("adds up each champion and sorts by games played", () => {
    const { games, champions } = computeChampionStats(PUUID, [
      game("EUW1_1", 1, true, 10, 2, 5),
      game("EUW1_2", 2, false, 1, 5, 1),
      game("EUW1_3", 1, false, 4, 4, 3),
    ]);
    expect(games).toBe(3);
    expect(champions).toEqual([
      {
        championId: 1,
        championName: "Champ1",
        games: 2,
        wins: 1,
        losses: 1,
        winrate: 50,
        kills: 7,
        deaths: 3,
        assists: 4,
        kda: 3.67,
        csPerMinute: 7,
      },
      expect.objectContaining({ championId: 2, games: 1, wins: 0, winrate: 0, kda: 0.4 }),
    ]);
  });

  it("breaks a tie in games with the better winrate", () => {
    const { champions } = computeChampionStats(PUUID, [game("EUW1_1", 1, false, 0, 1, 0), game("EUW1_2", 2, true, 0, 1, 0)]);
    expect(champions.map((c) => c.championId)).toEqual([2, 1]);
  });

  it("leaves remakes out", () => {
    const { games, champions } = computeChampionStats(PUUID, [game("EUW1_1", 1, true, 0, 0, 0, true)]);
    expect(games).toBe(0);
    expect(champions).toEqual([]);
  });

  it("gives a null KDA when the player never died", () => {
    const { champions } = computeChampionStats(PUUID, [game("EUW1_1", 1, true, 5, 0, 5)]);
    expect(champions[0]!.kda).toBeNull();
  });
});
