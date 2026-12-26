import mongoose from "mongoose";
import { createApp } from "../../src/create-app";
import { asNext } from "../helpers/http";
import { useTestDatabase } from "../helpers/mongo";

useTestDatabase();

describe("GET /api/health", () => {
  it("answers ok to the Next server", async () => {
    const res = await asNext(createApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: "ok" } });
  });

  it("does not advertise Express", async () => {
    const res = await asNext(createApp()).get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("test database", () => {
  it("is reachable", async () => {
    const ping = await mongoose.connection.db!.admin().ping();
    expect(ping.ok).toBe(1);
  });
});
