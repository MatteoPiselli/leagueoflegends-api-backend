import { PERSONAL_KEY_WINDOWS, RateLimiter } from "../../../../src/lib/riot/rate-limiter";

function limiterAt(windows = PERSONAL_KEY_WINDOWS) {
  const clock = { now: 1_000_000 };
  return { clock, limiter: new RateLimiter(windows, () => clock.now) };
}

describe("RateLimiter", () => {
  it("lets the first 20 requests go at once", () => {
    const { limiter } = limiterAt();
    const waits = Array.from({ length: 20 }, () => limiter.reserve(60_000));
    expect(waits).toEqual(Array(20).fill(0));
  });

  it("pushes the 21st request to the next second", () => {
    const { limiter } = limiterAt();
    for (let i = 0; i < 20; i++) limiter.reserve(60_000);
    expect(limiter.reserve(60_000)).toBe(1_000);
  });

  it("respects 100 requests per 2 minutes across seconds", () => {
    const { clock, limiter } = limiterAt();
    let last = 0;
    for (let i = 0; i < 100; i++) last = limiter.reserve(Infinity)!;
    // 100 requests at 20/s take 5 s of slots; the 101st waits for the first to leave the 2-minute window.
    expect(last).toBe(4_000);
    expect(limiter.reserve(Infinity)).toBe(120_000);
    // Two minutes later the first second's requests have left the window.
    clock.now += 120_000;
    expect(limiter.reserve(Infinity)).toBe(0);
  });

  it("books nothing when the slot is beyond the allowed wait", () => {
    const { limiter } = limiterAt([{ limit: 1, windowMs: 1_000 }]);
    expect(limiter.reserve(0)).toBe(0);
    expect(limiter.reserve(500)).toBeUndefined();
    // The refused call did not take a slot.
    expect(limiter.reserve(1_000)).toBe(1_000);
  });

  it("frees slots as time passes", () => {
    const { clock, limiter } = limiterAt([{ limit: 2, windowMs: 1_000 }]);
    limiter.reserve(0);
    limiter.reserve(0);
    clock.now += 1_000;
    expect(limiter.reserve(0)).toBe(0);
  });

  it("holds every request until a 429 block ends", () => {
    const { limiter } = limiterAt();
    limiter.block(3_000);
    expect(limiter.reserve(10_000)).toBe(3_000);
  });
});
