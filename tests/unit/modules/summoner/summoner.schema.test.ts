import { puuidParams } from "../../../../src/lib/schemas";
import { riotIdParams } from "../../../../src/modules/summoner/summoner.schema";

describe("riotIdParams", () => {
  it.each([
    ["Faker", "KR1"],
    ["Hide on bush", "EUW"],
    ["Ça va.ok_", "ÉTÉ"],
  ])("accepts %s#%s", (gameName, tagLine) => {
    expect(riotIdParams.safeParse({ gameName, tagLine }).success).toBe(true);
  });

  it("trims spaces around the parts", () => {
    expect(riotIdParams.parse({ gameName: " Faker ", tagLine: " KR1 " })).toEqual({ gameName: "Faker", tagLine: "KR1" });
  });

  it.each([
    ["", "EUW"],
    ["a".repeat(17), "EUW"],
    ["Faker", "K"],
    ["Faker", "TOOLONG"],
    ["Fa/ker", "EUW"],
    ["Faker", "E#W"],
    ["../admin", "EUW"],
  ])("refuses %s#%s", (gameName, tagLine) => {
    expect(riotIdParams.safeParse({ gameName, tagLine }).success).toBe(false);
  });
});

describe("puuidParams", () => {
  it("accepts a Riot PUUID", () => {
    expect(puuidParams.safeParse({ puuid: "a".repeat(52) + "-_" + "b".repeat(24) }).success).toBe(true);
  });

  it.each(["short", "x".repeat(101), "a".repeat(60) + "$ne"])("refuses %s", (puuid) => {
    expect(puuidParams.safeParse({ puuid }).success).toBe(false);
  });
});
