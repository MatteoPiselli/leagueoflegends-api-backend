import express from "express";
import request from "supertest";
import { AppError } from "../../../src/lib/errors";
import { errorHandler } from "../../../src/middlewares/error-handler";

function appThrowing(error: unknown) {
  const app = express();
  app.get("/", () => {
    throw error;
  });
  app.use(errorHandler);
  return app;
}

describe("errorHandler", () => {
  it("sends an AppError's status, code and message", async () => {
    const res = await request(appThrowing(new AppError(404, "SUMMONER_NOT_FOUND", "Summoner not found"))).get("/");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: "SUMMONER_NOT_FOUND", message: "Summoner not found" } });
  });

  it("includes details when the AppError has some", async () => {
    const res = await request(appThrowing(new AppError(400, "VALIDATION_ERROR", "Invalid", [{ path: "x" }]))).get("/");
    expect(res.body.error.details).toEqual([{ path: "x" }]);
  });

  it("hides unexpected errors behind a generic 500 and logs them", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await request(appThrowing(new Error("Riot said: RGAPI-secret is invalid"))).get("/");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
    expect(JSON.stringify(res.body)).not.toContain("RGAPI");
    expect(log).toHaveBeenCalled();
  });

  it("keeps the status of other 4xx body-parser errors", async () => {
    const res = await request(appThrowing({ status: 415, type: "charset.unsupported" })).get("/");
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("does not log client errors", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    await request(appThrowing(new AppError(404, "NOT_FOUND", "x"))).get("/");
    expect(log).not.toHaveBeenCalled();
  });
});
