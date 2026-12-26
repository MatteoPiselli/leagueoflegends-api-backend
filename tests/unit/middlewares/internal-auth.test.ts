import express from "express";
import request from "supertest";
import { errorHandler } from "../../../src/middlewares/error-handler";
import { INTERNAL_TOKEN_HEADER, internalAuth } from "../../../src/middlewares/internal-auth";

const app = express();
app.use(internalAuth);
app.get("/", (_req, res) => {
  res.json({ ok: true });
});
app.use(errorHandler);

describe("internalAuth", () => {
  it("lets the right token through", async () => {
    const res = await request(app).get("/").set(INTERNAL_TOKEN_HEADER, process.env.INTERNAL_API_TOKEN!);
    expect(res.status).toBe(200);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["shorter", "test"],
    ["same length, different", "x".repeat(process.env.INTERNAL_API_TOKEN!.length)],
    ["token with a suffix", `${process.env.INTERNAL_API_TOKEN}x`],
  ])("rejects a %s token", async (_label, token) => {
    const call = request(app).get("/");
    const res = await (token === undefined ? call : call.set(INTERNAL_TOKEN_HEADER, token));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });
});
