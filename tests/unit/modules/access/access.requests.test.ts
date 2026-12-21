import * as repository from "../../../../src/modules/access/access.repository";
import { acceptRequest, checkDiscordSignIn, listRequests, refuseRequest, requestAccess } from "../../../../src/modules/access/access.service";
import { type AccessEntry, type AccessRequest, MAX_PENDING_REQUESTS } from "../../../../src/modules/access/access.types";

jest.mock("../../../../src/modules/access/access.repository");

const NOW = Date.UTC(2026, 11, 22, 12);
const DAY = 24 * 60 * 60 * 1000;
const ID = "123456789012345678";
const PROFILE = { username: "kazuya", avatarUrl: null };
const repo = jest.mocked(repository);

const entry = (expiresAt: Date | null): AccessEntry => ({
  id: "e1",
  type: "discord",
  identifier: ID,
  label: "kazuya",
  username: "kazuya",
  avatarUrl: null,
  addedAt: new Date(NOW - 40 * DAY),
  expiresAt,
});
const pending: AccessRequest = { id: "r1", identifier: ID, ...PROFILE, requestedAt: new Date(NOW - DAY) };

beforeEach(() => {
  jest.resetAllMocks();
  repo.find.mockResolvedValue(null);
});

describe("requestAccess", () => {
  it("stores a new request", async () => {
    repo.refreshRequest.mockResolvedValue(false);
    repo.countRequests.mockResolvedValue(MAX_PENDING_REQUESTS - 1);

    await expect(requestAccess(ID, PROFILE, NOW)).resolves.toEqual({ queued: true });
    expect(repo.createRequest).toHaveBeenCalledWith(ID, PROFILE, new Date(NOW));
  });

  it("refreshes an existing request, even when the queue is full", async () => {
    repo.refreshRequest.mockResolvedValue(true);
    repo.countRequests.mockResolvedValue(MAX_PENDING_REQUESTS);

    await expect(requestAccess(ID, PROFILE, NOW)).resolves.toEqual({ queued: true });
    expect(repo.createRequest).not.toHaveBeenCalled();
  });

  it("stores nothing and says so when the queue is full", async () => {
    repo.refreshRequest.mockResolvedValue(false);
    repo.countRequests.mockResolvedValue(MAX_PENDING_REQUESTS);

    await expect(requestAccess(ID, PROFILE, NOW)).resolves.toEqual({ queued: false });
    expect(repo.createRequest).not.toHaveBeenCalled();
  });

  it("lets an account with an expired entry ask again", async () => {
    repo.find.mockResolvedValue(entry(new Date(NOW - DAY)));
    repo.refreshRequest.mockResolvedValue(false);
    repo.countRequests.mockResolvedValue(0);

    await expect(requestAccess(ID, PROFILE, NOW)).resolves.toEqual({ queued: true });
  });

  it.each([
    ["a guest with a live entry", ID, () => repo.find.mockResolvedValue(entry(null))],
    ["the owner", process.env.OWNER_DISCORD_ID!, () => undefined],
  ])("answers 409 for %s", async (_name, identifier, arrange) => {
    arrange();

    await expect(requestAccess(identifier, PROFILE, NOW)).rejects.toMatchObject({ status: 409, code: "ACCESS_ALREADY_GRANTED" });
    expect(repo.refreshRequest).not.toHaveBeenCalled();
  });
});

describe("listRequests", () => {
  it("flags a full queue", async () => {
    repo.listRequests.mockResolvedValue([pending]);
    await expect(listRequests()).resolves.toEqual({ requests: [pending], full: false });

    repo.listRequests.mockResolvedValue(Array<AccessRequest>(MAX_PENDING_REQUESTS).fill(pending));
    await expect(listRequests()).resolves.toMatchObject({ full: true });
  });
});

describe("acceptRequest", () => {
  it("grants access for the chosen time, then drops the request", async () => {
    repo.findRequest.mockResolvedValue(pending);
    repo.grantDiscord.mockResolvedValue(entry(new Date(NOW + 30 * DAY)));

    await acceptRequest("r1", 30, NOW);

    expect(repo.grantDiscord).toHaveBeenCalledWith(ID, PROFILE, new Date(NOW + 30 * DAY));
    expect(repo.removeRequest).toHaveBeenCalledWith("r1");
  });

  it("grants access with no end for never", async () => {
    repo.findRequest.mockResolvedValue(pending);
    repo.grantDiscord.mockResolvedValue(entry(null));

    await acceptRequest("r1", null, NOW);

    expect(repo.grantDiscord).toHaveBeenCalledWith(ID, PROFILE, null);
  });

  it("answers 404 for an unknown request and grants nothing", async () => {
    repo.findRequest.mockResolvedValue(null);

    await expect(acceptRequest("r1", 7, NOW)).rejects.toMatchObject({ status: 404, code: "ACCESS_REQUEST_NOT_FOUND" });
    expect(repo.grantDiscord).not.toHaveBeenCalled();
  });
});

describe("refuseRequest", () => {
  it("answers 404 for an unknown request", async () => {
    repo.removeRequest.mockResolvedValue(false);

    await expect(refuseRequest("r1")).rejects.toMatchObject({ status: 404, code: "ACCESS_REQUEST_NOT_FOUND" });
  });
});

describe("checkDiscordSignIn", () => {
  it("refreshes the profile of a guest who gets in", async () => {
    repo.find.mockResolvedValue(entry(null));

    await expect(checkDiscordSignIn(ID, PROFILE, NOW)).resolves.toMatchObject({ allowed: true, owner: false });
    expect(repo.updateDiscordProfile).toHaveBeenCalledWith(ID, PROFILE);
  });

  it.each([
    ["an expired guest", ID, () => repo.find.mockResolvedValue(entry(new Date(NOW)))],
    ["a stranger", ID, () => undefined],
    ["the owner", process.env.OWNER_DISCORD_ID!, () => undefined],
  ])("writes nothing for %s", async (_name, identifier, arrange) => {
    arrange();

    await checkDiscordSignIn(identifier, PROFILE, NOW);

    expect(repo.updateDiscordProfile).not.toHaveBeenCalled();
  });
});
