import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../../src/create-app";
import { useTestDatabase } from "../helpers/mongo";

useTestDatabase();

describe("GET /api/health", () => {
  it("answers ok", async () => {
    const res = await request(createApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: "ok" } });
  });

  it("does not advertise Express", async () => {
    const res = await request(createApp()).get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("test database", () => {
  it("is reachable", async () => {
    const ping = await mongoose.connection.db!.admin().ping();
    expect(ping.ok).toBe(1);
  });
});
