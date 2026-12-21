import { kda, round1, winrate } from "../../../src/lib/stats";

describe("stats helpers", () => {
  it("rounds to one decimal", () => expect(round1(2.345)).toBe(2.3));
  it("gives a winrate in percent, 0 without games", () => {
    expect(winrate(2, 3)).toBe(66.7);
    expect(winrate(0, 0)).toBe(0);
  });
  it("gives the KDA to two decimals, null without deaths", () => {
    expect(kda(10, 3, 5)).toBe(5);
    expect(kda(7, 3, 0)).toBe(2.33);
    expect(kda(5, 0, 5)).toBeNull();
  });
});
