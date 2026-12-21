import { isFresh } from "../../../src/lib/cache";

describe("isFresh", () => {
  const now = Date.UTC(2026, 11, 21);
  it("is fresh just before the TTL", () => expect(isFresh(new Date(now - 999), 1_000, now)).toBe(true));
  it("is stale at the TTL", () => expect(isFresh(new Date(now - 1_000), 1_000, now)).toBe(false));
});
