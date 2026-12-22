import { validate } from "../../middlewares/validate";
import { leagueParams } from "./esport.schema";
import * as service from "./esport.service";

export const getSchedule = validate({ params: leagueParams }, async ({ params }, _req, res) => {
  res.json({ data: await service.getSchedule(params.league) });
});
