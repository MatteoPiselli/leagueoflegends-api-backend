import { Router } from "express";
import * as controller from "./masteries.controller";

export const masteriesRouter = Router();

masteriesRouter.get("/:puuid/masteries", controller.getMasteries);
