import { createApp } from "../../../src/create-app";
import { USER_ID_HEADER } from "../../../src/middlewares/rate-limit";
import { AccessEntryModel } from "../../../src/modules/access/access.model";
import { asNext } from "../../helpers/http";
import { useTestDatabase } from "../../helpers/mongo";

useTestDatabase();

const OWNER = `discord:${process.env.OWNER_DISCORD_ID}`;
const owner = () => asNext(createApp()).set(USER_ID_HEADER, OWNER);

describe("POST /internal/access/check", () => {
  it("lets the owner in", async () => {
    const res = await asNext(createApp())
      .post("/internal/access/check")
      .send({ type: "discord", identifier: process.env.OWNER_DISCORD_ID });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ allowed: true, owner: true, expiresAt: null });
  });

  it("finds an invited e-mail whatever its case, and refuses others", async () => {
    await AccessEntryModel.create({ type: "email", identifier: "recruiter@example.com", label: "Recruteur" });
    const app = asNext(createApp());

    const invited = await app.post("/internal/access/check").send({ type: "email", identifier: "Recruiter@Example.com" });
    expect(invited.body.data).toEqual({ allowed: true, owner: false, expiresAt: null });

    const stranger = await app.post("/internal/access/check").send({ type: "email", identifier: "someone@example.com" });
    expect(stranger.body.data.allowed).toBe(false);
  });

  it("refuses an expired invitation", async () => {
    await AccessEntryModel.create({ type: "discord", identifier: "123456789012345678", label: "Ami", expiresAt: new Date(Date.now() - 1000) });
    const res = await asNext(createApp()).post("/internal/access/check").send({ type: "discord", identifier: "123456789012345678" });
    expect(res.body.data.allowed).toBe(false);
  });

  it("refuses operators and malformed identities", async () => {
    const app = asNext(createApp());
    expect((await app.post("/internal/access/check").send({ type: "email", identifier: { $ne: "" } })).status).toBe(400);
    expect((await app.post("/internal/access/check").send({ type: "discord", identifier: "1" })).status).toBe(400);
  });

  it("is not reachable without the internal token", async () => {
    const res = await (await import("supertest")).default(createApp()).post("/internal/access/check").send({ type: "discord", identifier: process.env.OWNER_DISCORD_ID });
    expect(res.status).toBe(401);
  });
});

describe("admin routes", () => {
  it("adds, lists and removes entries for the owner", async () => {
    const added = await owner()
      .post("/internal/access/entries")
      .send({ type: "email", identifier: "Recruiter@Example.com", label: "Recruteur", expiresInDays: 7 });
    expect(added.status).toBe(201);
    expect(added.body.data).toMatchObject({ type: "email", identifier: "recruiter@example.com", label: "Recruteur" });
    const expiresIn = new Date(added.body.data.expiresAt as string).getTime() - Date.now();
    expect(expiresIn).toBeGreaterThan(6.9 * 24 * 3600_000);

    const listed = await owner().get("/internal/access/entries");
    const id = added.body.data.id as string;
    expect(listed.body.data).toEqual([expect.objectContaining({ id, expired: false })]);
    expect(listed.body.data[0]).not.toHaveProperty("_id");

    expect((await owner().delete(`/internal/access/entries/${id}`)).status).toBe(204);
    expect((await owner().get("/internal/access/entries")).body.data).toEqual([]);
  });

  it("answers 409 for a duplicate and 404 for an unknown entry", async () => {
    // The unique index is built in the background on a fresh test database.
    await AccessEntryModel.init();
    const entry = { type: "discord", identifier: "123456789012345678", label: "Ami", expiresInDays: null };
    await owner().post("/internal/access/entries").send(entry);
    const duplicate = await owner().post("/internal/access/entries").send(entry);
    expect(duplicate.status).toBe(409);
    expect((await owner().delete("/internal/access/entries/64b7f0c2a1b2c3d4e5f60718")).status).toBe(404);
  });

  it.each([
    ["no user", undefined],
    ["a guest", "discord:123456789012345678"],
    ["the owner ID as an e-mail user", `email:${process.env.OWNER_DISCORD_ID}`],
  ])("refuses %s with 403", async (_name, user) => {
    const app = asNext(createApp());
    const res = await (user ? app.set(USER_ID_HEADER, user) : app).get("/internal/access/entries");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });
});
