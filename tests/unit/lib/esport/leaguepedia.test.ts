import { getSchedule, logoFiles, overviewPattern, toEvents, toLogos } from "../../../../src/lib/esport/leaguepedia";
import { mockFetch } from "../../../helpers/esport";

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
    expect(overviewPattern("lpl", 2026)).toBe("LPL/2026 Season/%");
    expect(overviewPattern("worlds", 2026)).toBe("2026 Season World Championship%");
    expect(overviewPattern("msi", 2026)).toBe("2026 Mid-Season Invitational%");
    expect(overviewPattern("first_stand", 2026)).toBe("2026 First Stand%");
  });

  it("leaves the online qualifiers of the Esports World Cup out", () => {
    expect(overviewPattern("ewc", 2026)).toBe("Esports World Cup 2026");
  });
});

describe("getSchedule", () => {
  it("still asks for the last results between two seasons, and for the matches to come first", async () => {
    const fetch = mockFetch({ "action=cargoquery": { cargoquery: [] } });
    await getSchedule("lec", new Date("2026-12-26T12:00:00Z"));

    const query = new URL(fetch.mock.calls[0]![0]).searchParams;
    expect(query.get("where")).toBe(
      '(MS.OverviewPage LIKE "LEC/2026 Season/%" OR MS.OverviewPage LIKE "LEC/2027 Season/%")' +
        ' AND MS.DateTime_UTC >= "2026-06-29 12:00:00" AND MS.DateTime_UTC <= "2027-01-25 12:00:00"',
    );
    expect(query.get("order_by")).toBe("MS.DateTime_UTC DESC");
  });
});

describe("logoFiles", () => {
  it("asks for the square emblem first, under the name of the team's page", () => {
    expect(logoFiles("Team Secret (Vietnamese Team)", "Team Secret (Vietnamese Team)logo profile.png")).toEqual([
      "Team Secret (Vietnamese Team)logo square.png",
      "Team Secret (Vietnamese Team)logo profile.png",
    ]);
  });

  it("names a file once, and does without the logo of a team that has no page", () => {
    expect(logoFiles("Gen.G", "Gen.Glogo square.png")).toEqual(["Gen.Glogo square.png"]);
    // "TBD" has a square file on the wiki, a placeholder.
    expect(logoFiles("TBD", null)).toEqual([]);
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

  it("takes the sigle and the logo of the teams that have a page", () => {
    const logos = new Map([["G2 Esportslogo square.png", "https://static.wikia.nocookie.net/g2.png"]]);
    const rows = [row({ Short1: "G2", Image1: "G2 Esportslogo square.png", Short2: "", Image2: "Unknown.png" })];
    expect(toEvents("lec", rows, now, logos)[0]?.teams).toMatchObject([
      { name: "G2 Esports", code: "G2", image: "https://static.wikia.nocookie.net/g2.png" },
      { name: "Fnatic", code: null, image: null },
    ]);
  });

  it("prefers the square emblem to the logo that carries the team's name", () => {
    const logos = new Map([
      ["G2 Esportslogo square.png", "https://img/g2-square"],
      ["G2 Esportslogo profile.png", "https://img/g2-profile"],
      ["Fnaticlogo profile.png", "https://img/fnc-profile"],
    ]);
    const rows = [row({ Image1: "G2 Esportslogo profile.png", Image2: "Fnaticlogo profile.png" })];
    expect(toEvents("lec", rows, now, logos)[0]?.teams).toMatchObject([
      { image: "https://img/g2-square" },
      // No square emblem on the wiki: the team's own logo is better than none.
      { image: "https://img/fnc-profile" },
    ]);
  });

  it("drops what the wiki adds to a name to tell namesakes apart", () => {
    const [event] = toEvents("ewc", [row({ Team1: "Team Secret (Vietnamese Team)" })], now);
    expect(event?.teams[0].name).toBe("Team Secret");
  });

  it("marks a future match as unstarted", () => {
    const [event] = toEvents("lec", [row({ Winner: null, Team1Score: null, Team2Score: null, "DateTime UTC": "2026-06-20 16:00:00" })], now);
    expect(event).toMatchObject({ state: "unstarted", teams: [{ gameWins: null, outcome: null }, { outcome: null }] });
  });

  it("leaves out a past match without a winner, and matches without teams", () => {
    expect(toEvents("lec", [row({ Winner: null }), row({ Team2: "" })], now)).toEqual([]);
  });
});

describe("toLogos", () => {
  const page = (title: string, thumburl?: string) => ({ title, imageinfo: thumburl ? [{ thumburl }] : undefined });

  it("gives the address of each file, under the name that was asked", () => {
    const body = {
      query: {
        normalized: [{ from: "File:g2 logo.png", to: "File:G2 logo.png" }],
        pages: { "1": page("File:G2 logo.png", "https://img/g2"), "2": page("File:FNC.png", "https://img/fnc") },
      },
    };
    expect([...toLogos(["g2 logo.png", "FNC.png"], body)]).toEqual([
      ["g2 logo.png", "https://img/g2"],
      ["FNC.png", "https://img/fnc"],
    ]);
  });

  it("leaves out a file the wiki does not have, and survives an empty answer", () => {
    expect(toLogos(["Nope.png"], { query: { pages: { "-1": page("File:Nope.png") } } }).size).toBe(0);
    expect(toLogos(["Nope.png"], {}).size).toBe(0);
  });
});
