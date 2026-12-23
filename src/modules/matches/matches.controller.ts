import { puuidParams } from "../../lib/schemas";
import { validate } from "../../middlewares/validate";
import { matchIdParams, matchListQuery } from "./matches.schema";
import * as service from "./matches.service";

export const getMatchList = validate({ params: puuidParams, query: matchListQuery }, async ({ params, query }, _req, res) => {
  res.json({ data: await service.getMatchList(params.puuid, query.queue, query.count) });
});

export const getMatch = validate({ params: matchIdParams }, async ({ params }, _req, res) => {
  res.json({ data: await service.getMatch(params.matchId) });
});

export const getMatchRanks = validate({ params: matchIdParams }, async ({ params }, _req, res) => {
  res.json({ data: await service.getMatchRanks(params.matchId) });
});
