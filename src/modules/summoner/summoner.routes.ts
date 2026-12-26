import { Router } from "express";
import * as controller from "./summoner.controller";

export const summonerRouter = Router();

summonerRouter.get("/by-riot-id/:gameName/:tagLine", controller.getByRiotId);
summonerRouter.get("/:puuid", controller.getByPuuid);
