import { Router } from "express";
import { requireOwner } from "../../middlewares/require-owner";
import * as controller from "./access.controller";

/** Mounted on /internal/access: called by Next only, never by a browser. */
export const accessRouter = Router();

// Sign-in check, made by Auth.js for every identity.
accessRouter.post("/check", controller.check);

// Admin page of the owner.
accessRouter.get("/entries", requireOwner, controller.listEntries);
accessRouter.post("/entries", requireOwner, controller.addEntry);
accessRouter.delete("/entries/:id", requireOwner, controller.removeEntry);
