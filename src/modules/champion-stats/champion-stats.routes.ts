import { Router } from "express";
import * as controller from "./champion-stats.controller";

export const championStatsRouter = Router();

championStatsRouter.get("/:puuid/champion-stats", controller.getChampionStats);
