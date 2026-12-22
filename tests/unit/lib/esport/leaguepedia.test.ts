import { overviewPattern, toEvents } from "../../../../src/lib/esport/leaguepedia";

const now = new Date("2026-06-10T12:00:00Z");
const row = (extra: Record<string, string | null> = {}) => ({
  MatchId: "LEC/2026 Season/Spring Split_Week 1_1",
  Team1: "G2 Esports",
  Team2: "Fnatic",
  Team1Score: "2",
  Team2Score: "1",
  Winner: "1",
  BestOf: "3",
  "DateTime UTC": "2026-06-01 16:00:00",
  Tab: "Week 1",
  ...extra,
});

describe("overviewPattern", () => {
  it("matches the season pages of regional leagues and international events", () => {
    expect(overviewPattern("lfl", 2026)).toBe("LFL/2026 Season/%");
    expect(overviewPattern("worlds", 2026)).toBe("2026 Season World Championship%");
    expect(overviewPattern("msi", 2026)).toBe("2026 Mid-Season Invitational%");
    expect(overviewPattern("first_stand", 2026)).toBe("2026 First Stand%");
  });
});

describe("toEvents", () => {
  it("maps a finished match with the series score", () => {
    expect(toEvents("lec", [row()], now)).toEqual([
      {
        id: "LEC/2026 Season/Spring Split_Week 1_1",
        league: "lec",
        startTime: "2026-06-01T16:00:00.000Z",
        state: "completed",
        blockName: "Week 1",
        bestOf: 3,
        teams: [
          { name: "G2 Esports", code: null, image: null, gameWins: 2, outcome: "win" },
          { name: "Fnatic", code: null, image: null, gameWins: 1, outcome: "loss" },
        ],
      },
    ]);
  });

  it("marks a future match as unstarted", () => {
    const [event] = toEvents("lec", [row({ Winner: null, Team1Score: null, Team2Score: null, "DateTime UTC": "2026-06-20 16:00:00" })], now);
    expect(event).toMatchObject({ state: "unstarted", teams: [{ gameWins: null, outcome: null }, { outcome: null }] });
  });

  it("leaves out a past match without a winner, and matches without teams", () => {
    expect(toEvents("lec", [row({ Winner: null }), row({ Team2: "" })], now)).toEqual([]);
  });
});
