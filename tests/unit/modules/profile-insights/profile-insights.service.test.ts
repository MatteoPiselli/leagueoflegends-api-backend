import { toMatch } from "../../../../src/modules/matches/matches.service";
import type { RiotMatch } from "../../../../src/modules/matches/matches.types";
import { playedGames } from "../../../../src/modules/matches/played-games";
import {
  byDay,
  byRole,
  computeInsights,
  currentStreak,
  playedWith,
} from "../../../../src/modules/profile-insights/profile-insights.service";
import { riotMatch } from "../../../helpers/riot-match";

const PUUID = "p".repeat(78);
const FRIEND = "f".repeat(78);

interface GameOptions {
  win?: boolean;
  endedAt?: number;
  position?: string;
  friend?: "ally" | "enemy";
}

/** A match of the player; `friend` optionally replaces an ally or an enemy. */
function game(id: string, { win = true, endedAt = Date.UTC(2026, 11, 21, 12), position = "MIDDLE", friend }: GameOptions = {}) {
  const riot: RiotMatch = riotMatch(id, PUUID, { win, endedAt });
  riot.info.participants[0]!.teamPosition = position;
  if (friend) {
    // participants[1] is an ally (team 100), participants[9] an enemy (team 200).
    const slot = riot.info.participants[friend === "ally" ? 1 : 9]!;
    Object.assign(slot, { puuid: FRIEND, riotIdGameName: `Friend ${id}`, riotIdTagline: "EUW" });
  }
  return toMatch(riot);
}

const games = (...matches: ReturnType<typeof game>[]) => playedGames(PUUID, matches);

describe("currentStreak", () => {
  it("counts identical results from the newest game", () => {
    expect(currentStreak(games(game("1"), game("2"), game("3", { win: false })))).toEqual({ result: "win", count: 2 });
  });

  it("covers every game when they all match", () => {
    expect(currentStreak(games(game("1", { win: false }), game("2", { win: false })))).toEqual({ result: "loss", count: 2 });
  });

  it("is null without games", () => {
    expect(currentStreak([])).toBeNull();
  });
});

describe("byRole", () => {
  it("groups by position, most played first, and skips games without one", () => {
    const roles = byRole(
      games(game("1", { position: "TOP" }), game("2", { position: "UTILITY" }), game("3", { position: "UTILITY", win: false }), game("4", { position: "" })),
    );
    expect(roles.map((r) => [r.role, r.games, r.wins])).toEqual([
      ["UTILITY", 2, 1],
      ["TOP", 1, 1],
    ]);
  });
});

describe("playedWith", () => {
  it("lists allies met at least twice with the shared record, newest Riot ID", () => {
    const mates = playedWith(games(game("2", { friend: "ally" }), game("1", { friend: "ally", win: false })));
    // The fixture's other allies are the same in every game, so look at the friend only.
    expect(mates.filter((m) => m.puuid === FRIEND)).toEqual([{ puuid: FRIEND, gameName: "Friend 2", tagLine: "EUW", profileIconId: 29, games: 2, wins: 1, winrate: 50 }]);
  });

  it("takes the icon of the newest match that has one", () => {
    const played = games(game("3", { friend: "ally" }), game("2", { friend: "ally" }), game("1", { friend: "ally" }));
    const icon = (index: number, profileIconId: number | null) => {
      played[index]!.match.participants.find((p) => p.puuid === FRIEND)!.profileIconId = profileIconId;
    };
    // The newest match was stored before icons were kept.
    icon(0, null);
    icon(1, 4568);
    icon(2, 7);

    expect(playedWith(played).find((m) => m.puuid === FRIEND)?.profileIconId).toBe(4568);

    icon(1, null);
    icon(2, null);
    expect(playedWith(played).find((m) => m.puuid === FRIEND)?.profileIconId).toBeNull();
  });

  it("ignores opponents and one-off allies", () => {
    const mates = playedWith(games(game("1", { friend: "enemy" }), game("2", { friend: "enemy" }), game("3", { friend: "ally" })));
    expect(mates.map((m) => m.puuid)).not.toContain(FRIEND);
  });
});

describe("byDay", () => {
  it("cuts days at midnight in Paris, newest first", () => {
    const days = byDay(
      games(
        // 23:30 UTC on Dec 21 is already Dec 22 in Paris (UTC+1).
        game("3", { endedAt: Date.UTC(2026, 11, 21, 23, 30) }),
        game("2", { endedAt: Date.UTC(2026, 11, 21, 20), win: false }),
        game("1", { endedAt: Date.UTC(2026, 11, 21, 10) }),
      ),
    );
    expect(days).toEqual([
      { date: "2026-12-22", wins: 1, losses: 0, matchIds: ["3"] },
      { date: "2026-12-21", wins: 1, losses: 1, matchIds: ["2", "1"] },
    ]);
  });
});

describe("computeInsights", () => {
  it("puts the summary together and leaves remakes out", () => {
    const remake = toMatch(riotMatch("R", PUUID, { remake: true }));
    const insights = computeInsights(PUUID, [game("1"), remake, game("2", { win: false })]);
    expect(insights.summary).toMatchObject({ games: 2, wins: 1, losses: 1, winrate: 50, streak: { result: "win", count: 1 } });
    expect(insights.byDay.flatMap((d) => d.matchIds)).not.toContain("R");
  });
});

describe("playedWith order", () => {
  it("puts the most shared games first", () => {
    // The friend takes ally slot 1 in two games out of three; the three other fixture allies play all three.
    const mates = playedWith(games(game("1", { friend: "ally" }), game("2", { friend: "ally" }), game("3")));
    expect(mates.map((m) => m.games)).toEqual([3, 3, 3, 2]);
    expect(mates.at(-1)!.puuid).toBe(FRIEND);
  });
});
