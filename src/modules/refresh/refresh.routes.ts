import { Router } from "express";
import * as controller from "./refresh.controller";

export const refreshRouter = Router();

refreshRouter.post("/:puuid/refresh", controller.refresh);
