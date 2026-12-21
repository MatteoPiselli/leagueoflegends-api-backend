import { loadEnv } from "../../../src/config/env";

const valid = {
  CONNECTION_STRING: "mongodb+srv://cluster.example.net/summonerfinder",
  RIOT_API_KEY: "RGAPI-test",
  INTERNAL_API_TOKEN: "a".repeat(32),
  OWNER_DISCORD_ID: "123456789012345678",
};

describe("loadEnv", () => {
  it("parses a valid environment and applies defaults", () => {
    const env = loadEnv(valid);
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe("development");
  });

  it("treats the lolesports key as optional, empty meaning absent", () => {
    expect(loadEnv(valid).LOLESPORTS_API_KEY).toBeUndefined();
    expect(loadEnv({ ...valid, LOLESPORTS_API_KEY: "" }).LOLESPORTS_API_KEY).toBeUndefined();
    expect(loadEnv({ ...valid, LOLESPORTS_API_KEY: "k" }).LOLESPORTS_API_KEY).toBe("k");
  });

  it("coerces PORT to a number", () => {
    expect(loadEnv({ ...valid, PORT: "4000" }).PORT).toBe(4000);
  });

  it("treats empty strings as missing", () => {
    expect(loadEnv({ ...valid, PORT: "" }).PORT).toBe(3000);
    expect(() => loadEnv({ ...valid, RIOT_API_KEY: "" })).toThrow("RIOT_API_KEY");
  });

  it("rejects a short internal token", () => {
    expect(() => loadEnv({ ...valid, INTERNAL_API_TOKEN: "short" })).toThrow("INTERNAL_API_TOKEN");
  });

  it("rejects a connection string that is not a MongoDB URI", () => {
    expect(() => loadEnv({ ...valid, CONNECTION_STRING: "http://x" })).toThrow("CONNECTION_STRING");
  });

  it("names the variables without leaking their values", () => {
    const secret = "RGAPI-should-not-appear";
    expect(() => loadEnv({ ...valid, RIOT_API_KEY: secret, OWNER_DISCORD_ID: "nope" })).toThrow(
      /^Invalid environment variables: OWNER_DISCORD_ID$/,
    );
  });
});
