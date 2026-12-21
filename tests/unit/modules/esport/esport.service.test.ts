import type { EsportEvent, EsportTeam } from "../../../../src/lib/esport/types";
import { LIST_SIZE, splitSchedule } from "../../../../src/modules/esport/esport.service";

const team: EsportTeam = { name: "G2", code: "G2", image: null, gameWins: null, outcome: null };
const event = (id: string, state: EsportEvent["state"], day: number): EsportEvent => ({
  id,
  league: "lec",
  startTime: new Date(Date.UTC(2026, 5, day, 16)).toISOString(),
  state,
  blockName: null,
  bestOf: 3,
  teams: [team, team],
});

describe("splitSchedule", () => {
  it("puts the nearest upcoming match first and the latest result first", () => {
    const schedule = splitSchedule("lec", [
      event("old", "completed", 1),
      event("far", "unstarted", 20),
      event("live", "inProgress", 10),
      event("recent", "completed", 8),
      event("near", "unstarted", 12),
    ]);
    expect(schedule.league).toBe("lec");
    expect(schedule.live.map((e) => e.id)).toEqual(["live"]);
    expect(schedule.upcoming.map((e) => e.id)).toEqual(["near", "far"]);
    expect(schedule.results.map((e) => e.id)).toEqual(["recent", "old"]);
  });

  it(`keeps ${LIST_SIZE} matches per list`, () => {
    const many = Array.from({ length: 15 }, (_, i) => [event(`u${i}`, "unstarted", i + 1), event(`c${i}`, "completed", i + 1)]).flat();
    const schedule = splitSchedule("lec", many);
    expect(schedule.upcoming).toHaveLength(LIST_SIZE);
    expect(schedule.upcoming[0]!.id).toBe("u0");
    expect(schedule.results).toHaveLength(LIST_SIZE);
    expect(schedule.results[0]!.id).toBe("c14");
  });
});
