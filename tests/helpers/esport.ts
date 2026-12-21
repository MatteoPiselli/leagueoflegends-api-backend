/** An lolesports team as the API sends it. */
export const lolTeam = (name: string, outcome: "win" | "loss" | null = null, gameWins = 0) => ({
  name,
  code: name.slice(0, 3).toUpperCase(),
  image: `https://static.lolesports.com/teams/${name}.png`,
  result: { outcome, gameWins },
  record: { wins: 5, losses: 3 },
});

/** An lolesports schedule event. */
export const lolEvent = (id: string, state: string, startTime: string, league = "lec") => ({
  startTime,
  state,
  type: "match",
  blockName: "Semaine 1",
  league: { slug: league, name: league.toUpperCase() },
  match: {
    id,
    teams: [lolTeam("G2", state === "completed" ? "win" : null, 2), lolTeam("Fnatic", state === "completed" ? "loss" : null, 1)],
    strategy: { type: "bestOf", count: 3 },
  },
});

type Routes = Record<string, unknown>;

/**
 * Replaces global fetch: the first route whose key is contained in the URL
 * answers with its JSON (or with its status when it is a number). Unknown
 * URLs fail like a network error.
 */
export function mockFetch(routes: Routes) {
  return jest.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const url = input instanceof Request ? input.url : String(input);
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (key === undefined) return Promise.reject(new TypeError(`fetch failed: ${url}`));
    const answer = routes[key];
    if (typeof answer === "number") return Promise.resolve(new Response("{}", { status: answer }));
    return Promise.resolve(new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } }));
  });
}
