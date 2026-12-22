import { currentTournament, toEvents, toLeague, toStandings } from "../../../../src/lib/esport/lolesports";
import { lolEvent, lolTeam } from "../../../helpers/esport";

describe("toEvents", () => {
  it("maps a match of a supported league", () => {
    expect(toEvents([lolEvent("1", "completed", "2026-06-01T16:00:00Z")])).toEqual([
      {
        id: "1",
        league: "lec",
        startTime: "2026-06-01T16:00:00.000Z",
        state: "completed",
        blockName: "Semaine 1",
        bestOf: 3,
        teams: [
          { name: "G2", code: "G2", image: "https://static.lolesports.com/teams/G2.png", gameWins: 2, outcome: "win" },
          { name: "Fnatic", code: "FNA", image: "https://static.lolesports.com/teams/Fnatic.png", gameWins: 1, outcome: "loss" },
        ],
      },
    ]);
  });

  it("drops shows, other leagues and unknown states", () => {
    const show = { ...lolEvent("1", "unstarted", "2026-06-01T16:00:00Z"), type: "show" };
    expect(
      toEvents([show, lolEvent("2", "unstarted", "2026-06-01T16:00:00Z", "lfl"), lolEvent("3", "postponed", "2026-06-01T16:00:00Z")]),
    ).toEqual([]);
  });
});

describe("toLeague", () => {
  it("knows the supported leagues by their slug", () => {
    expect(toLeague("lec")).toBe("lec");
    expect(toLeague("worlds")).toBe("worlds");
    expect(toLeague("lfl")).toBeUndefined();
  });

  it.each(["first_stand", "first-stand", "firststand", "First_Stand"])("takes %s for First Stand", (slug) => {
    expect(toLeague(slug)).toBe("first_stand");
  });

  it("names a First Stand match with our own league name", () => {
    expect(toEvents([lolEvent("1", "unstarted", "2026-03-16T13:00:00Z", "first-stand")])[0]?.league).toBe("first_stand");
  });
});

describe("currentTournament", () => {
  const tournaments = [
    { id: "a", slug: "winter", startDate: "2026-01-10", endDate: "2026-03-01" },
    { id: "b", slug: "spring", startDate: "2026-03-20", endDate: "2026-06-01" },
    { id: "c", slug: "summer", startDate: "2026-07-01", endDate: "2026-09-20" },
  ];

  it("picks the running tournament", () => {
    expect(currentTournament(tournaments, "2026-04-02")?.slug).toBe("spring");
  });

  it("falls back to the last one that started", () => {
    expect(currentTournament(tournaments, "2026-06-15")?.slug).toBe("spring");
    expect(currentTournament(tournaments, "2025-12-01")).toBeUndefined();
  });
});

describe("toStandings", () => {
  it("uses the first stage that has a ranking, sorted by rank", () => {
    const standings = toStandings("spring", [
      { name: "Playoffs", sections: [{ rankings: [] }] },
      {
        name: "Regular Season",
        sections: [{ rankings: [{ ordinal: 2, teams: [lolTeam("Fnatic")] }, { ordinal: 1, teams: [lolTeam("G2")] }] }],
      },
    ]);
    expect(standings).toMatchObject({ tournament: "spring", stage: "Regular Season" });
    expect(standings!.rows.map((r) => [r.rank, r.name, r.wins, r.losses])).toEqual([
      [1, "G2", 5, 3],
      [2, "Fnatic", 5, 3],
    ]);
  });

  it("gives nothing when no stage is ranked", () => {
    expect(toStandings("spring", [{ name: "Playoffs", sections: [] }])).toBeUndefined();
  });
});
