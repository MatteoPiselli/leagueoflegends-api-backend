import { Router } from "express";
import * as controller from "./esport.controller";

export const esportRouter = Router();

esportRouter.get("/:league/schedule", controller.getSchedule);
