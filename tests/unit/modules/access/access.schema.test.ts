import { entryIdParams, identity, newEntry } from "../../../../src/modules/access/access.schema";

describe("identity", () => {
  it("accepts a Discord ID and a normalized e-mail", () => {
    expect(identity.parse({ type: "discord", identifier: "123456789012345678" })).toEqual({
      type: "discord",
      identifier: "123456789012345678",
    });
    expect(identity.parse({ type: "email", identifier: "  Recruiter@Example.COM " })).toEqual({
      type: "email",
      identifier: "recruiter@example.com",
    });
  });

  it.each([
    { type: "discord", identifier: "abc" },
    { type: "email", identifier: "not-an-email" },
    { type: "github", identifier: "x" },
    { type: "email", identifier: { $ne: null } },
  ])("refuses %j", (input) => {
    expect(identity.safeParse(input).success).toBe(false);
  });
});

describe("newEntry", () => {
  const base = { type: "email", identifier: "a@b.co", label: "Recruteur" };

  it("accepts the offered expiries and never", () => {
    for (const expiresInDays of [7, 30, 90, null]) {
      expect(newEntry.safeParse({ ...base, expiresInDays }).success).toBe(true);
    }
  });

  it("refuses another expiry, a missing one and an empty label", () => {
    expect(newEntry.safeParse({ ...base, expiresInDays: 365 }).success).toBe(false);
    expect(newEntry.safeParse(base).success).toBe(false);
    expect(newEntry.safeParse({ ...base, label: " ", expiresInDays: 7 }).success).toBe(false);
  });
});

describe("entryIdParams", () => {
  it("accepts ObjectIds only", () => {
    expect(entryIdParams.safeParse({ id: "64b7f0c2a1b2c3d4e5f60718" }).success).toBe(true);
    expect(entryIdParams.safeParse({ id: "../x" }).success).toBe(false);
  });
});
