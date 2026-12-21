import { puuidParams } from "../../lib/schemas";
import { validate } from "../../middlewares/validate";
import { championStatsQuery } from "./champion-stats.schema";
import * as service from "./champion-stats.service";

export const getChampionStats = validate(
  { params: puuidParams, query: championStatsQuery },
  async ({ params, query }, _req, res) => {
    res.json({ data: await service.getChampionStats(params.puuid, query.queue) });
  },
);
