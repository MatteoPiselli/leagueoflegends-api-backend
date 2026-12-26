import { createApp } from "../../../src/create-app";
import { USER_ID_HEADER } from "../../../src/middlewares/rate-limit";
import { AccessEntryModel, AccessRequestModel } from "../../../src/modules/access/access.model";
import { MAX_PENDING_REQUESTS } from "../../../src/modules/access/access.types";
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

const GUEST = "123456789012345678";
const AVATAR = `https://cdn.discordapp.com/avatars/${GUEST}/abc123.png`;
const guestId = (n: number) => String(200000000000000000n + BigInt(n));

type Listed = { id: string; username: string; avatarUrl: string | null };
const pendingRequests = async () => ((await owner().get("/internal/access/requests")).body as { data: { requests: Listed[]; full: boolean } }).data;
const entries = async () => ((await owner().get("/internal/access/entries")).body as { data: Record<string, unknown>[] }).data;

describe("access requests", () => {
  it("files a request, shows it to the owner and lets the person in once accepted", async () => {
    const next = asNext(createApp());

    const filed = await next.post("/internal/access/requests").send({ identifier: GUEST, username: "kazuya", avatarUrl: AVATAR });
    expect(filed.status).toBe(200);
    expect(filed.body.data).toEqual({ queued: true });

    const listed = await pendingRequests();
    expect(listed.full).toBe(false);
    expect(listed.requests).toHaveLength(1);
    expect(listed.requests[0]).toMatchObject({ identifier: GUEST, username: "kazuya", avatarUrl: AVATAR });
    expect(listed.requests[0]).not.toHaveProperty("_id");
    const id = listed.requests[0]!.id;

    const accepted = await owner().post(`/internal/access/requests/${id}/accept`).send({ expiresInDays: 30 });
    expect(accepted.status).toBe(201);
    expect(accepted.body.data).toMatchObject({ type: "discord", identifier: GUEST, label: "kazuya", username: "kazuya", avatarUrl: AVATAR });
    expect(new Date(accepted.body.data.expiresAt as string).getTime() - Date.now()).toBeGreaterThan(29.9 * 24 * 3600_000);

    expect((await pendingRequests()).requests).toEqual([]);
    const checked = await next.post("/internal/access/check").send({ type: "discord", identifier: GUEST });
    expect(checked.body.data.allowed).toBe(true);
    expect((await next.post("/internal/access/requests").send({ identifier: GUEST, username: "kazuya" })).status).toBe(409);
  });

  it("keeps one request per account and refreshes it", async () => {
    await AccessRequestModel.init();
    const next = asNext(createApp());
    await next.post("/internal/access/requests").send({ identifier: GUEST, username: "old_name", avatarUrl: AVATAR });
    await next.post("/internal/access/requests").send({ identifier: GUEST, username: "new_name" });

    const { requests } = await pendingRequests();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ username: "new_name", avatarUrl: null });
  });

  it("renews an expired entry instead of adding a second one", async () => {
    const addedAt = new Date(Date.now() - 40 * 24 * 3600_000);
    await AccessEntryModel.create({ type: "discord", identifier: GUEST, label: "old_name", addedAt, expiresAt: new Date(Date.now() - 1000) });
    const next = asNext(createApp());
    await next.post("/internal/access/requests").send({ identifier: GUEST, username: "new_name" });
    const id = (await pendingRequests()).requests[0]!.id;

    expect((await owner().post(`/internal/access/requests/${id}/accept`).send({ expiresInDays: null })).status).toBe(201);

    const listed = await entries();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ label: "new_name", expiresAt: null, expired: false, addedAt: addedAt.toISOString() });
  });

  it("refuses a request, and the person may ask again", async () => {
    const next = asNext(createApp());
    await next.post("/internal/access/requests").send({ identifier: GUEST, username: "kazuya" });
    const id = (await pendingRequests()).requests[0]!.id;

    expect((await owner().delete(`/internal/access/requests/${id}`)).status).toBe(204);
    expect((await next.post("/internal/access/check").send({ type: "discord", identifier: GUEST })).body.data.allowed).toBe(false);
    expect((await owner().delete(`/internal/access/requests/${id}`)).status).toBe(404);
    expect((await owner().post(`/internal/access/requests/${id}/accept`).send({ expiresInDays: 7 })).body.error.code).toBe("ACCESS_REQUEST_NOT_FOUND");
    expect((await next.post("/internal/access/requests").send({ identifier: GUEST, username: "kazuya" })).body.data).toEqual({ queued: true });
  });

  it("drops the pending request of an account the owner adds by hand", async () => {
    await asNext(createApp()).post("/internal/access/requests").send({ identifier: GUEST, username: "kazuya" });

    await owner().post("/internal/access/entries").send({ type: "discord", identifier: GUEST, label: "Ami", expiresInDays: null });

    expect((await pendingRequests()).requests).toEqual([]);
  });

  it("stops storing new requests once the queue is full", async () => {
    await AccessRequestModel.insertMany(
      Array.from({ length: MAX_PENDING_REQUESTS }, (_, n) => ({ identifier: guestId(n), username: `user${n}`, requestedAt: new Date() })),
    );
    const next = asNext(createApp());

    const turnedAway = await next.post("/internal/access/requests").send({ identifier: GUEST, username: "kazuya" });
    expect(turnedAway.body.data).toEqual({ queued: false });
    expect(await AccessRequestModel.countDocuments()).toBe(MAX_PENDING_REQUESTS);

    const refreshed = await next.post("/internal/access/requests").send({ identifier: guestId(0), username: "renamed" });
    expect(refreshed.body.data).toEqual({ queued: true });
    expect((await pendingRequests()).full).toBe(true);
  });

  it("refuses values that would be shown on the admin page", async () => {
    const next = asNext(createApp());
    const bad = [
      { identifier: GUEST, username: "kazuya", avatarUrl: "https://evil.test/a.png" },
      { identifier: GUEST, username: "x".repeat(81) },
      { identifier: { $ne: "" }, username: "kazuya" },
      { identifier: "1", username: "kazuya" },
    ];
    for (const body of bad) expect((await next.post("/internal/access/requests").send(body)).status).toBe(400);
    expect(await AccessRequestModel.countDocuments()).toBe(0);
  });

  it.each([
    ["get", "/internal/access/requests"],
    ["post", "/internal/access/requests/64b7f0c2a1b2c3d4e5f60718/accept"],
    ["delete", "/internal/access/requests/64b7f0c2a1b2c3d4e5f60718"],
  ] as const)("keeps %s %s for the owner", async (method, path) => {
    const res = await asNext(createApp()).set(USER_ID_HEADER, `discord:${GUEST}`)[method](path).send({ expiresInDays: 7 });
    expect(res.status).toBe(403);
  });
});

describe("profile kept on entries", () => {
  it("takes the name and avatar sent at sign-in, and leaves them alone on a session check", async () => {
    await AccessEntryModel.create({ type: "discord", identifier: GUEST, label: "Ami" });
    const next = asNext(createApp());

    const signIn = await next.post("/internal/access/check").send({ type: "discord", identifier: GUEST, username: "kazuya", avatarUrl: AVATAR });
    expect(signIn.body.data).toEqual({ allowed: true, owner: false, expiresAt: null });
    await next.post("/internal/access/check").send({ type: "discord", identifier: GUEST });

    const [entry] = await entries();
    expect(entry).toMatchObject({ label: "Ami", username: "kazuya", avatarUrl: AVATAR });
  });

  it("answers null for entries written before the profile existed", async () => {
    await AccessEntryModel.collection.insertOne({ type: "email", identifier: "a@b.co", label: "Recruteur", addedAt: new Date(), expiresAt: null });

    const [entry] = await entries();
    expect(entry).toMatchObject({ username: null, avatarUrl: null });
  });
});
