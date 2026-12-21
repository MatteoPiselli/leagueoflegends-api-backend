import type { RequestHandler } from "express";
import { validate } from "../../middlewares/validate";
import { entryIdParams, identity, newEntry } from "./access.schema";
import * as service from "./access.service";

export const check = validate({ body: identity }, async ({ body }, _req, res) => {
  res.json({ data: await service.check(body.type, body.identifier) });
});

export const listEntries: RequestHandler = async (_req, res) => {
  res.json({ data: await service.listEntries() });
};

export const addEntry = validate({ body: newEntry }, async ({ body }, _req, res) => {
  res.status(201).json({ data: await service.addEntry(body) });
});

export const removeEntry = validate({ params: entryIdParams }, async ({ params }, _req, res) => {
  await service.removeEntry(params.id);
  res.status(204).end();
});
