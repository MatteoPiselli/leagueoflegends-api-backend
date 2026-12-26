import type { RequestHandler } from "express";
import { validate } from "../../middlewares/validate";
import { acceptBody, checkBody, idParams, newEntry, newRequest } from "./access.schema";
import * as service from "./access.service";

export const check = validate({ body: checkBody }, async ({ body }, _req, res) => {
  const result =
    body.type === "discord" && body.username
      ? await service.checkDiscordSignIn(body.identifier, { username: body.username, avatarUrl: body.avatarUrl })
      : await service.check(body.type, body.identifier);
  res.json({ data: result });
});

export const listEntries: RequestHandler = async (_req, res) => {
  res.json({ data: await service.listEntries() });
};

export const addEntry = validate({ body: newEntry }, async ({ body }, _req, res) => {
  res.status(201).json({ data: await service.addEntry(body) });
});

export const removeEntry = validate({ params: idParams }, async ({ params }, _req, res) => {
  await service.removeEntry(params.id);
  res.status(204).end();
});

export const requestAccess = validate({ body: newRequest }, async ({ body }, _req, res) => {
  const { identifier, ...profile } = body;
  res.json({ data: await service.requestAccess(identifier, profile) });
});

export const listRequests: RequestHandler = async (_req, res) => {
  res.json({ data: await service.listRequests() });
};

export const acceptRequest = validate({ params: idParams, body: acceptBody }, async ({ params, body }, _req, res) => {
  res.status(201).json({ data: await service.acceptRequest(params.id, body.expiresInDays) });
});

export const refuseRequest = validate({ params: idParams }, async ({ params }, _req, res) => {
  await service.refuseRequest(params.id);
  res.status(204).end();
});
