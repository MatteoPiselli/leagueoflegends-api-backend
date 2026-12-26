import { z } from "zod";
import { AppError } from "../../../../src/lib/errors";
import { orNotFound, RiotBadResponseError, RiotClient, RiotNotFoundError, riotPath } from "../../../../src/lib/riot/client";

/** For the tests that are not about the answer itself. */
const ANY = z.unknown();

function json(status: number, body: unknown = {}, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function setup(responses: (Response | Error)[]) {
  const fetch = jest.fn((_url: string, _init?: RequestInit): Promise<Response> => {
    const next = responses.shift();
    if (!next) return Promise.reject(new Error("no more responses"));
    return next instanceof Response ? Promise.resolve(next) : Promise.reject(next);
  });
  const sleeps: number[] = [];
  const client = new RiotClient({
    apiKey: () => "RGAPI-test",
    fetch: fetch as unknown as typeof globalThis.fetch,
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
  });
  return { client, fetch, sleeps };
}

async function caught(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected a rejection");
}

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("riotPath", () => {
  it("encodes interpolated values", () => {
    expect(riotPath`/riot/account/v1/accounts/by-riot-id/${"Faker Fan"}/${"EUW#1"}`).toBe(
      "/riot/account/v1/accounts/by-riot-id/Faker%20Fan/EUW%231",
    );
  });

  it("stops path traversal in a value", () => {
    expect(riotPath`/lol/match/v5/matches/${"../../admin"}`).toBe("/lol/match/v5/matches/..%2F..%2Fadmin");
  });
});

describe("RiotClient.get", () => {
  it("sends the key in X-Riot-Token, never in the URL", async () => {
    const { client, fetch } = setup([json(200, { puuid: "p" })]);

    await expect(client.get("regional", "/riot/account/v1/accounts/by-puuid/p", ANY)).resolves.toEqual({ puuid: "p" });

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://europe.api.riotgames.com/riot/account/v1/accounts/by-puuid/p");
    expect(url).not.toContain("RGAPI");
    expect((init!.headers as Record<string, string>)["X-Riot-Token"]).toBe("RGAPI-test");
  });

  it("uses euw1 for platform routing", async () => {
    const { client, fetch } = setup([json(200, [])]);
    await client.get("platform", "/lol/league/v4/entries/by-puuid/p", ANY);
    expect(fetch.mock.calls[0]![0]).toMatch(/^https:\/\/euw1\.api\.riotgames\.com\//);
  });

  it("throws RiotNotFoundError on 404", async () => {
    const { client } = setup([json(404)]);
    expect(await caught(client.get("regional", "/x", ANY))).toBeInstanceOf(RiotNotFoundError);
  });

  it("waits for a short Retry-After and retries once", async () => {
    const { client, fetch, sleeps } = setup([json(429, {}, { "retry-after": "2" }), json(200, { ok: true })]);

    await expect(client.get("regional", "/x", ANY)).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sleeps).toEqual([2_000]);
  });

  it("gives up with 503 when Retry-After is long", async () => {
    const { client, fetch } = setup([json(429, {}, { "retry-after": "60" })]);

    const error = (await caught(client.get("regional", "/x", ANY))) as AppError;
    expect(error).toMatchObject({ status: 503, code: "RIOT_RATE_LIMITED", details: { retryAfterSeconds: 60 } });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not hold the whole host for a method-level 429", async () => {
    const { client, sleeps } = setup([
      json(429, {}, { "retry-after": "60", "x-rate-limit-type": "method" }),
      json(200, { ok: true }),
    ]);
    expect(await caught(client.get("regional", "/a", ANY))).toMatchObject({ status: 503 });
    // The next call to another endpoint leaves at once.
    await expect(client.get("regional", "/b", ANY)).resolves.toEqual({ ok: true });
    expect(sleeps).toEqual([]);
  });

  it("holds the host after an application-level 429", async () => {
    const { client, fetch } = setup([json(429, {}, { "retry-after": "60", "x-rate-limit-type": "application" })]);
    await caught(client.get("regional", "/a", ANY));
    // 60 s is beyond the 10 s queue limit: refused without calling Riot.
    expect(await caught(client.get("regional", "/b", ANY))).toMatchObject({ status: 503 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("gives up after a second 429", async () => {
    const { client } = setup([json(429, {}, { "retry-after": "1" }), json(429, {}, { "retry-after": "1" })]);
    expect(await caught(client.get("regional", "/x", ANY))).toMatchObject({ status: 503 });
  });

  it("retries a 5xx once", async () => {
    const { client, fetch } = setup([json(503), json(200, { ok: true })]);
    await expect(client.get("regional", "/x", ANY)).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("turns a refused key into a 502 without leaking Riot's answer", async () => {
    const { client } = setup([json(403, { status: { message: "Forbidden" } })]);
    const error = (await caught(client.get("regional", "/x", ANY))) as AppError;
    expect(error).toMatchObject({ status: 502, code: "RIOT_UNAVAILABLE", message: "Riot API is unavailable" });
  });

  it("does not log the key", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = setup([json(401)]);
    await caught(client.get("regional", "/x", ANY));
    expect(JSON.stringify(log.mock.calls)).not.toContain("RGAPI-test");
  });

  it("maps a timeout to 504", async () => {
    const { client } = setup([new DOMException("timed out", "TimeoutError")]);
    expect(await caught(client.get("regional", "/x", ANY))).toMatchObject({ status: 504, code: "RIOT_TIMEOUT" });
  });

  it("maps a network failure to 502", async () => {
    const { client } = setup([new TypeError("fetch failed")]);
    expect(await caught(client.get("regional", "/x", ANY))).toMatchObject({ status: 502, code: "RIOT_UNAVAILABLE" });
  });

  it("refuses to queue past the allowed wait", async () => {
    const responses = Array.from({ length: 21 }, () => json(200, {}));
    const fetch = jest.fn(() => Promise.resolve(responses.shift()!));
    const client = new RiotClient({
      apiKey: () => "k",
      fetch: fetch as unknown as typeof globalThis.fetch,
      sleep: () => Promise.resolve(),
      maxQueueWaitMs: 0,
    });
    for (let i = 0; i < 20; i++) await client.get("regional", "/x", ANY);
    expect(await caught(client.get("regional", "/x", ANY))).toMatchObject({ status: 503, code: "RIOT_RATE_LIMITED" });
    expect(fetch).toHaveBeenCalledTimes(20);
  });
});

describe("RiotClient.get, on what Riot answers", () => {
  const schema = z.object({ gold: z.number(), players: z.array(z.object({ name: z.string() })) });

  it("returns the fields of the schema and drops the others", async () => {
    const { client } = setup([json(200, { gold: 1, players: [{ name: "a", extra: true }], other: 2 })]);
    await expect(client.get("regional", "/x", schema)).resolves.toEqual({ gold: 1, players: [{ name: "a" }] });
  });

  it.each([
    ["a missing field", { players: [] }, "gold"],
    ["a field of another type", { gold: 1, players: [{ name: 42 }] }, "players.0.name"],
    ["something else entirely", "secret-value", "(root)"],
  ])("refuses %s with a 502 and names it in the log", async (_case, body, field) => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, fetch } = setup([json(200, body)]);
    const error = await caught(client.get("regional", "/x", schema));
    expect(error).toBeInstanceOf(RiotBadResponseError);
    expect(error).toMatchObject({ status: 502, code: "RIOT_BAD_RESPONSE", details: undefined });
    expect(log).toHaveBeenCalledWith(`Riot API answer unreadable: ${field}`);
    // The same question would get the same answer: no retry.
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("logs five fields at most, and no value", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = setup([json(200, { gold: "secret-value", players: Array.from({ length: 10 }, () => ({ name: 0 })) })]);
    await caught(client.get("regional", "/x", schema));
    expect(log.mock.calls).toEqual([
      ["Riot API answer unreadable: gold, players.0.name, players.1.name, players.2.name, players.3.name"],
    ]);
  });

  it("refuses an answer that is not JSON", async () => {
    const { client } = setup([new Response("<html>")]);
    expect(await caught(client.get("regional", "/x", schema))).toBeInstanceOf(RiotBadResponseError);
  });

  it.each([
    ["a cut connection", new TypeError("terminated"), 502, "RIOT_UNAVAILABLE"],
    ["a timeout", new DOMException("timed out", "TimeoutError"), 504, "RIOT_TIMEOUT"],
  ])("does not mistake %s while the body is read for a bad answer", async (_case, broken, status, code) => {
    const response = new Response("{}");
    jest.spyOn(response, "json").mockRejectedValue(broken);
    const { client } = setup([response]);
    expect(await caught(client.get("regional", "/x", schema))).toMatchObject({ status, code });
  });
});

describe("orNotFound", () => {
  const mine = new Error("mine");
  it("replaces a Riot 404 with the caller's error", async () => {
    await expect(orNotFound(Promise.reject(new RiotNotFoundError()), () => mine)).rejects.toBe(mine);
  });
  it("lets other errors and results through", async () => {
    const other = new Error("other");
    await expect(orNotFound(Promise.reject(other), () => mine)).rejects.toBe(other);
    await expect(orNotFound(Promise.resolve(1), () => mine)).resolves.toBe(1);
  });
});
