import { puuidParams } from "../../lib/schemas";
import { validate } from "../../middlewares/validate";
import { riotIdParams } from "./summoner.schema";
import * as service from "./summoner.service";

export const getByRiotId = validate({ params: riotIdParams }, async ({ params }, _req, res) => {
  res.json({ data: await service.getByRiotId(params.gameName, params.tagLine) });
});

export const getByPuuid = validate({ params: puuidParams }, async ({ params }, _req, res) => {
  res.json({ data: await service.getByPuuid(params.puuid) });
});
