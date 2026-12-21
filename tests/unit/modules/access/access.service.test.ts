import * as repository from "../../../../src/modules/access/access.repository";
import { addEntry, check } from "../../../../src/modules/access/access.service";
import type { AccessEntry } from "../../../../src/modules/access/access.types";

jest.mock("../../../../src/modules/access/access.repository", () => ({
  find: jest.fn(),
  removeRequestOf: jest.fn(),
  add: jest.fn((entry: Pick<AccessEntry, "type" | "identifier" | "label" | "expiresAt">) =>
    Promise.resolve({ ...entry, id: "1", username: null, avatarUrl: null, addedAt: new Date() }),
  ),
}));

const NOW = Date.UTC(2026, 11, 21, 12);
const DAY = 24 * 60 * 60 * 1000;
const repo = jest.mocked(repository);
const entry = (expiresAt: Date | null): AccessEntry => ({
  id: "1",
  type: "email",
  identifier: "a@b.co",
  label: "Recruteur",
  username: null,
  avatarUrl: null,
  addedAt: new Date(NOW - DAY),
  expiresAt,
});

describe("check", () => {
  it("always lets the owner in, without reading the list", async () => {
    await expect(check("discord", process.env.OWNER_DISCORD_ID!, NOW)).resolves.toEqual({ allowed: true, owner: true, expiresAt: null });
    expect(repo.find).not.toHaveBeenCalled();
  });

  it("does not treat an e-mail equal to the owner ID as the owner", async () => {
    repo.find.mockResolvedValue(null);
    await expect(check("email", process.env.OWNER_DISCORD_ID!, NOW)).resolves.toMatchObject({ allowed: false, owner: false });
  });

  it("lets in a guest with a live invitation", async () => {
    const expiresAt = new Date(NOW + DAY);
    repo.find.mockResolvedValue(entry(expiresAt));
    await expect(check("email", "a@b.co", NOW)).resolves.toEqual({ allowed: true, owner: false, expiresAt });
  });

  it("lets in a guest whose invitation never expires", async () => {
    repo.find.mockResolvedValue(entry(null));
    await expect(check("email", "a@b.co", NOW)).resolves.toMatchObject({ allowed: true });
  });

  it("refuses an expired invitation and an unknown person", async () => {
    repo.find.mockResolvedValue(entry(new Date(NOW)));
    await expect(check("email", "a@b.co", NOW)).resolves.toMatchObject({ allowed: false });
    repo.find.mockResolvedValue(null);
    await expect(check("discord", "123456789012345678", NOW)).resolves.toMatchObject({ allowed: false });
  });
});

describe("addEntry", () => {
  it("sets the expiry from the chosen number of days", async () => {
    const added = await addEntry({ type: "email", identifier: "a@b.co", label: "R", expiresInDays: 30 }, NOW);
    expect(added.expiresAt).toEqual(new Date(NOW + 30 * DAY));
  });

  it("keeps no expiry for never", async () => {
    const added = await addEntry({ type: "email", identifier: "a@b.co", label: "R", expiresInDays: null }, NOW);
    expect(added.expiresAt).toBeNull();
  });

  it("answers 409 for a duplicate", async () => {
    repo.add.mockResolvedValueOnce(null);
    await expect(addEntry({ type: "email", identifier: "a@b.co", label: "R", expiresInDays: 7 }, NOW)).rejects.toMatchObject({
      status: 409,
      code: "ACCESS_ENTRY_EXISTS",
    });
  });
});
