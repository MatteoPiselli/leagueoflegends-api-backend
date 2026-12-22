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
