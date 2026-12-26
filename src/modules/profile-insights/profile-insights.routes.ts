import { Router } from "express";
import * as controller from "./profile-insights.controller";

export const profileInsightsRouter = Router();

profileInsightsRouter.get("/:puuid/insights", controller.getInsights);
