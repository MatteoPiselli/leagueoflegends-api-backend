import { puuidParams } from "../../lib/schemas";
import { validate } from "../../middlewares/validate";
import { matchListQuery } from "../matches/matches.schema";
import * as service from "./profile-insights.service";

export const getInsights = validate({ params: puuidParams, query: matchListQuery }, async ({ params, query }, _req, res) => {
  res.json({ data: await service.getInsights(params.puuid, query.queue) });
});
