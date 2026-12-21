import { Router } from "express";
import * as controller from "./esport.controller";

export const esportRouter = Router();

esportRouter.get("/live", controller.getLive);
esportRouter.get("/:league/schedule", controller.getSchedule);
esportRouter.get("/:league/standings", controller.getStandings);
