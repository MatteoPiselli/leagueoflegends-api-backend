import { Router } from "express";
import * as controller from "./ranked.controller";

export const rankedRouter = Router();

rankedRouter.get("/:puuid/ranked", controller.getRanked);
