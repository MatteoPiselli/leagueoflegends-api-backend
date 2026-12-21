import { puuidParams } from "../../lib/schemas";
import { validate } from "../../middlewares/validate";
import * as service from "./refresh.service";

export const refresh = validate({ params: puuidParams }, async ({ params }, _req, res) => {
  res.json({ data: await service.refreshPlayer(params.puuid) });
});
