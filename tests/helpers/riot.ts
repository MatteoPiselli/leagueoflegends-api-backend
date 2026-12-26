import { readAnswer, riot, RiotNotFoundError } from "../../src/lib/riot/client";
import { type Queue, QUEUE_IDS, QUEUES } from "../../src/modules/matches/matches.types";

type Routes = Record<string, unknown>;

/** Where the last match IDs of one queue are asked: 100 of them, whatever the view. */
export const matchIdsPath = (puuid: string, queue: Queue) =>
  `/lol/match/v5/matches/by-puuid/${puuid}/ids?start=0&count=100&queue=${QUEUE_IDS[queue]}`;

/** The three queue lists the "all" filter reads; a queue left out has no match. */
export function matchIdsRoutes(puuid: string, lists: Partial<Record<Queue, unknown>> = {}): Routes {
  return Object.fromEntries(QUEUES.map((queue) => [matchIdsPath(puuid, queue), lists[queue] ?? []]));
}

/**
 * Replaces the shared Riot client with canned answers keyed by path.
 * The answers go through the real schemas, as those of Riot do. A path missing from `routes` answers like a Riot 404.
 */
export function mockRiot(routes: Routes) {
  return jest.spyOn(riot, "get").mockImplementation((_routing, path, schema) =>
    Promise.resolve().then(() => {
      if (!(path in routes)) throw new RiotNotFoundError();
      const answer = routes[path];
      if (answer instanceof Error) throw answer;
      return readAnswer(schema, answer);
    }),
  );
}
