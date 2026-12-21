import type { RequestHandler } from "express";
import { validate } from "../../middlewares/validate";
import { leagueParams } from "./esport.schema";
import * as service from "./esport.service";

export const getSchedule = validate({ params: leagueParams }, async ({ params }, _req, res) => {
  res.json({ data: await service.getSchedule(params.league) });
});

export const getStandings = validate({ params: leagueParams }, async ({ params }, _req, res) => {
  res.json({ data: await service.getStandings(params.league) });
});

export const getLive: RequestHandler = async (_req, res) => {
  res.json({ data: await service.getLive() });
};
