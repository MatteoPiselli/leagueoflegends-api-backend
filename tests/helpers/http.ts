import type { Express } from "express";
import request from "supertest";
import { INTERNAL_TOKEN_HEADER } from "../../src/middlewares/internal-auth";

/** Supertest agent that sends the internal token, like the Next server does. */
export function asNext(app: Express) {
  return request.agent(app).set(INTERNAL_TOKEN_HEADER, process.env.INTERNAL_API_TOKEN!);
}
