import { ladderPosition, LEAGUE_LAG_MS, READINGS_MAX_GAP_MS, type LpReading, lpGroups, type PlayedMatch } from "../../../../src/modules/matches/lp-change";

const T0 = Date.UTC(2026, 11, 21, 12);
const min = (n: number) => new Date(T0 + n * 60_000);

const reading = (at: number, wins: number, losses: number, lp: number, tier = "GOLD", division = "II"): LpReading => ({
  tier,
  division,
  lp,
  wins,
  losses,
  at: min(at),
});
const match = (matchId: string, endedAt: number, win: boolean, remake = false): PlayedMatch => ({ matchId, endedAt: min(endedAt), win, remake });
/** The matches that are a group of their own, with their LP. */
const lpChanges = (readings: LpReading[], matches: PlayedMatch[]) =>
  new Map(
    lpGroups(readings, matches)
      .filter((group) => group.matchIds.length === 1)
      .map((group) => [group.matchIds[0], group.lpChange]),
  );

describe("ladderPosition", () => {
  it("counts 400 per tier and 100 per division", () => {
    expect(ladderPosition({ tier: "IRON", division: "IV", lp: 0 })).toBe(0);
    expect(ladderPosition({ tier: "GOLD", division: "II", lp: 50 })).toBe(3 * 400 + 2 * 100 + 50);
  });

  it("puts every apex tier on one ladder above Diamond I", () => {
    expect(ladderPosition({ tier: "MASTER", division: "I", lp: 0 })).toBe(2800);
    expect(ladderPosition({ tier: "CHALLENGER", division: "I", lp: 1200 })).toBe(4000);
  });

  it("knows nothing about unknown tiers", () => {
    expect(ladderPosition({ tier: "UNRANKED", division: "I", lp: 0 })).toBeUndefined();
  });
});

describe("lpGroups, one match between two readings", () => {
  it("gives the LP of a single win between two readings", () => {
    const changes = lpChanges([reading(0, 10, 10, 40), reading(60, 11, 10, 61)], [match("A", 30, true)]);
    expect(changes).toEqual(new Map([["A", 21]]));
  });

  it("counts a promotion across divisions", () => {
    const changes = lpChanges([reading(0, 10, 10, 90, "GOLD", "II"), reading(60, 11, 10, 12, "GOLD", "I")], [match("A", 30, true)]);
    expect(changes.get("A")).toBe(22);
  });

  it("gives a loss as a negative change", () => {
    const changes = lpChanges([reading(0, 10, 10, 40), reading(60, 10, 11, 22)], [match("A", 30, false)]);
    expect(changes.get("A")).toBe(-18);
  });

  it("accepts a match that ended shortly before the first reading, as Riot lags", () => {
    const changes = lpChanges([reading(0, 10, 10, 40), reading(60, 11, 10, 61)], [match("A", -LEAGUE_LAG_MS / 60_000 + 1, true)]);
    expect(changes.get("A")).toBe(21);
  });

  it("gives no match its own LP when two games were counted", () => {
    const changes = lpChanges([reading(0, 10, 10, 40), reading(60, 12, 10, 80)], [match("A", 20, true), match("B", 40, true)]);
    expect(changes.size).toBe(0);
  });

  it("gives nothing when two known matches fall in the window", () => {
    const changes = lpChanges([reading(0, 10, 10, 40), reading(60, 11, 10, 61)], [match("A", 20, true), match("B", 40, false)]);
    expect(changes.size).toBe(0);
  });

  it("gives nothing when the result does not match the counter that moved", () => {
    const changes = lpChanges([reading(0, 10, 10, 40), reading(60, 11, 10, 61)], [match("A", 30, false)]);
    expect(changes.size).toBe(0);
  });

  it("gives nothing when no known match explains the game", () => {
    expect(lpChanges([reading(0, 10, 10, 40), reading(60, 11, 10, 61)], []).size).toBe(0);
  });

  it("gives nothing when the LP moved without a game (decay)", () => {
    expect(lpChanges([reading(0, 10, 10, 40), reading(60, 10, 10, 0)], [match("A", 30, true)]).size).toBe(0);
  });

  it("drops a match that two pairs of readings would both claim", () => {
    // A ended just before reading 2: it can explain pair 1-2 and, through the lag, pair 2-3.
    const readings = [reading(0, 10, 10, 40), reading(30, 11, 10, 60), reading(90, 12, 10, 80)];
    const changes = lpChanges(readings, [match("A", 25, true)]);
    expect(changes.has("A")).toBe(false);
  });

  it("sorts readings by time first", () => {
    const changes = lpChanges([reading(60, 11, 10, 61), reading(0, 10, 10, 40)], [match("A", 30, true)]);
    expect(changes.get("A")).toBe(21);
  });
});

describe("lpGroups, several matches between two readings", () => {
  it("gives the matches their LP together, oldest first", () => {
    const readings = [reading(0, 10, 10, 40), reading(120, 12, 11, 62)];
    const groups = lpGroups(readings, [match("C", 90, false), match("A", 20, true), match("B", 50, true)]);
    expect(groups).toEqual([{ matchIds: ["A", "B", "C"], lpChange: 22 }]);
  });

  it("gives nothing when a counted game has no known match", () => {
    const readings = [reading(0, 10, 10, 40), reading(120, 12, 11, 62)];
    expect(lpGroups(readings, [match("A", 20, true), match("C", 90, false)])).toEqual([]);
  });

  it("gives nothing when the results do not add up to the counters", () => {
    const readings = [reading(0, 10, 10, 40), reading(120, 12, 10, 82)];
    expect(lpGroups(readings, [match("A", 20, true), match("B", 50, false)])).toEqual([]);
  });

  it("gives nothing when a remake ended among them", () => {
    const readings = [reading(0, 10, 10, 40), reading(120, 12, 10, 82)];
    expect(lpGroups(readings, [match("A", 20, true), match("R", 40, false, true), match("B", 50, true)])).toEqual([]);
  });

  it("leaves out a match the first reading had already counted", () => {
    // A ended 5 min before the reading at 30 and is in it: the next pair is B alone.
    const readings = [reading(0, 10, 10, 40), reading(30, 11, 10, 60), reading(90, 11, 11, 41)];
    const groups = lpGroups(readings, [match("A", 25, true), match("B", 70, false)]);
    expect(groups).toEqual([
      { matchIds: ["A"], lpChange: 20 },
      { matchIds: ["B"], lpChange: -19 },
    ]);
  });

  it("takes in a match the first reading had not counted yet", () => {
    // Nothing counted between 0 and 30, then two wins: A, which ended just before 30, and B.
    const readings = [reading(0, 10, 10, 40), reading(30, 10, 10, 40), reading(90, 12, 10, 80)];
    expect(lpGroups(readings, [match("A", 25, true), match("B", 70, true)])).toEqual([{ matchIds: ["A", "B"], lpChange: 40 }]);
  });

  it("gives nothing when an unsettled match ended just before the first reading: it may be the game counted", () => {
    // X was perhaps not in the reading at 0, and B perhaps not yet in the one at 60.
    const readings = [reading(0, 10, 10, 40), reading(60, 11, 10, 62)];
    expect(lpGroups(readings, [match("X", -2, true), match("B", 58, true)])).toEqual([]);
  });

  it("gives nothing for two readings more than a week apart", () => {
    const week = READINGS_MAX_GAP_MS / 60_000;
    expect(lpGroups([reading(0, 10, 10, 40), reading(week + 1, 11, 10, 60)], [match("A", 30, true)])).toEqual([]);
    expect(lpGroups([reading(0, 10, 10, 40), reading(week, 11, 10, 60)], [match("A", 30, true)])).toHaveLength(1);
  });

  it("puts two readings of the same instant in the order of their counters", () => {
    const readings = [reading(0, 11, 10, 60), reading(0, 10, 10, 40), reading(60, 12, 10, 80)];
    expect(lpGroups(readings, [match("A", -5, true), match("B", 30, true)])).toEqual([
      { matchIds: ["A"], lpChange: 20 },
      { matchIds: ["B"], lpChange: 20 },
    ]);
  });

  it("gives nothing when the counters went down (new season)", () => {
    expect(lpGroups([reading(0, 10, 10, 40), reading(60, 1, 0, 20)], [match("A", 30, true)])).toEqual([]);
  });
});
