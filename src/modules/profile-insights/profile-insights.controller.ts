import { puuidParams } from "../../lib/schemas";
import { validate } from "../../middlewares/validate";
import { queueQuery } from "../matches/matches.schema";
import * as service from "./profile-insights.service";

export const getInsights = validate({ params: puuidParams, query: queueQuery }, async ({ params, query }, _req, res) => {
  res.json({ data: await service.getInsights(params.puuid, query.queue) });
});
