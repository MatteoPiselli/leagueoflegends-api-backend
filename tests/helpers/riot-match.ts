import type { RiotMatch, RiotParticipant } from "../../src/modules/matches/matches.types";

/** A Riot participant with plausible stats; override what the test needs. */
export function riotParticipant(puuid: string, extra: Partial<RiotParticipant> = {}): RiotParticipant {
  return {
    puuid,
    riotIdGameName: `Player ${puuid.slice(0, 4)}`,
    riotIdTagline: "EUW",
    profileIcon: 29,
    championId: 157,
    championName: "Yasuo",
    champLevel: 16,
    teamId: 100,
    teamPosition: "MIDDLE",
    win: true,
    gameEndedInEarlySurrender: false,
    kills: 8,
    deaths: 4,
    assists: 6,
    totalMinionsKilled: 180,
    neutralMinionsKilled: 12,
    goldEarned: 12_500,
    totalDamageDealtToChampions: 24_000,
    visionScore: 20,
    item0: 3031,
    item1: 6672,
    item2: 3006,
    item3: 0,
    item4: 0,
    item5: 0,
    item6: 3340,
    summoner1Id: 4,
    summoner2Id: 14,
    perks: { styles: [{ style: 8000, selections: [{ perk: 8010 }] }, { style: 8400, selections: [] }] },
    ...extra,
  };
}

/** A Riot match where `puuid` plays with 9 others; `win` is for the player's team. */
export function riotMatch(
  matchId: string,
  puuid: string,
  { queueId = 420, endedAt = Date.UTC(2026, 11, 21, 12), win = true, remake = false } = {},
): RiotMatch {
  const others = Array.from({ length: 9 }, (_, i) =>
    riotParticipant(`other${i}`.padEnd(78, "x"), { teamId: i < 4 ? 100 : 200, win: i < 4 ? win : !win }),
  );
  return {
    metadata: { matchId },
    info: {
      gameCreation: endedAt - 30 * 60_000,
      gameDuration: 1_800,
      gameEndTimestamp: endedAt,
      gameVersion: "16.24.1",
      queueId,
      teams: [
        { teamId: 100, win },
        { teamId: 200, win: !win },
      ],
      participants: [riotParticipant(puuid, { win, gameEndedInEarlySurrender: remake }), ...others],
    },
  };
}
