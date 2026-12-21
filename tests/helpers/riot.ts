import { riot, RiotNotFoundError } from "../../src/lib/riot/client";

type Routes = Record<string, unknown>;

/**
 * Replaces the shared Riot client with canned answers keyed by path.
 * A path missing from `routes` answers like a Riot 404.
 */
export function mockRiot(routes: Routes) {
  return jest.spyOn(riot, "get").mockImplementation((_routing, path) => {
    if (!(path in routes)) return Promise.reject(new RiotNotFoundError());
    const answer = routes[path];
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
}
