import { Router } from "express";
import * as controller from "./matches.controller";

/** Mounted on /api/summoners. */
export const playerMatchesRouter = Router();
playerMatchesRouter.get("/:puuid/matches", controller.getMatchList);

/** Mounted on /api/matches. */
export const matchesRouter = Router();
matchesRouter.get("/:matchId", controller.getMatch);
matchesRouter.get("/:matchId/ranks", controller.getMatchRanks);
