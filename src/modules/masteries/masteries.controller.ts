import { puuidParams } from "../../lib/schemas";
import { validate } from "../../middlewares/validate";
import * as service from "./masteries.service";

export const getMasteries = validate({ params: puuidParams }, async ({ params }, _req, res) => {
  res.json({ data: await service.getMasteries(params.puuid) });
});
