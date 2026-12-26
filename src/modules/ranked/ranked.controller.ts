import { puuidParams } from "../../lib/schemas";
import { validate } from "../../middlewares/validate";
import * as service from "./ranked.service";

export const getRanked = validate({ params: puuidParams }, async ({ params }, _req, res) => {
  res.json({ data: await service.getRanked(params.puuid) });
});
