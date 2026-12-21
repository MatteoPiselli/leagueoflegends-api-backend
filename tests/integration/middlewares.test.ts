import request from "supertest";
import { createApp } from "../../src/create-app";
import { INTERNAL_TOKEN_HEADER } from "../../src/middlewares/internal-auth";
import { USER_ID_HEADER } from "../../src/middlewares/rate-limit";
import { asNext } from "../helpers/http";
import { useTestDatabase } from "../helpers/mongo";

useTestDatabase();

describe("internal token", () => {
  it("rejects a request without the token", async () => {
    const res = await request(createApp()).get("/api/health");
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: { code: "UNAUTHORIZED", message: "Missing or invalid internal token" } });
  });

  it("rejects a wrong token", async () => {
    const res = await request(createApp()).get("/api/health").set(INTERNAL_TOKEN_HEADER, "wrong");
    expect(res.status).toBe(401);
  });

  it("checks the token before parsing the body", async () => {
    const res = await request(createApp())
      .post("/api/anything")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(res.status).toBe(401);
  });
});

describe("errors", () => {
  it("answers an unknown route with a JSON 404", async () => {
    const res = await asNext(createApp()).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });

  it("answers malformed JSON with a 400", async () => {
    const res = await asNext(createApp())
      .post("/api/anything")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("refuses a body over 10 kB", async () => {
    const res = await asNext(createApp())
      .post("/api/anything")
      .send({ blob: "x".repeat(11 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });
});

describe("security headers", () => {
  it("sets the helmet headers", async () => {
    const res = await asNext(createApp()).get("/api/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["strict-transport-security"]).toBeDefined();
  });

  it("sends no CORS header", async () => {
    const res = await asNext(createApp()).get("/api/health").set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("rate limit", () => {
  it("limits each caller separately", async () => {
    const api = asNext(createApp({ limits: { perCaller: 2, global: 100 } }));
    for (let i = 0; i < 2; i++) {
      expect((await api.get("/api/health").set(USER_ID_HEADER, "discord:1")).status).toBe(200);
    }
    const blocked = await api.get("/api/health").set(USER_ID_HEADER, "discord:1");
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
    expect(blocked.headers["retry-after"]).toBeDefined();

    expect((await api.get("/api/health").set(USER_ID_HEADER, "discord:2")).status).toBe(200);
  });

  it("caps the whole instance even when callers rotate their identity", async () => {
    const api = asNext(createApp({ limits: { perCaller: 100, global: 3 } }));
    for (let i = 0; i < 3; i++) {
      expect((await api.get("/api/health").set(USER_ID_HEADER, `discord:${i}`)).status).toBe(200);
    }
    expect((await api.get("/api/health").set(USER_ID_HEADER, "discord:99")).status).toBe(429);
  });
});
