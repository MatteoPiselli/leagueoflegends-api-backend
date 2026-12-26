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

// Filed by Next when a Discord account signs in without being on the list.
accessRouter.post("/requests", controller.requestAccess);

// Answered by the owner on the admin page.
accessRouter.get("/requests", requireOwner, controller.listRequests);
accessRouter.post("/requests/:id/accept", requireOwner, controller.acceptRequest);
accessRouter.delete("/requests/:id", requireOwner, controller.refuseRequest);
