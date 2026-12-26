import { acceptBody, checkBody, idParams, identity, newEntry, newRequest } from "../../../../src/modules/access/access.schema";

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

describe("idParams", () => {
  it("accepts ObjectIds only", () => {
    expect(idParams.safeParse({ id: "64b7f0c2a1b2c3d4e5f60718" }).success).toBe(true);
    expect(idParams.safeParse({ id: "../x" }).success).toBe(false);
  });
});

const DISCORD = { identifier: "123456789012345678", username: "kazuya" };
const AVATAR = "https://cdn.discordapp.com/avatars/123456789012345678/a_1b2c3d.png";

describe("newRequest", () => {
  it("accepts a profile with or without an avatar", () => {
    expect(newRequest.parse({ ...DISCORD, avatarUrl: `${AVATAR}?size=128` })).toEqual({ ...DISCORD, avatarUrl: `${AVATAR}?size=128` });
    expect(newRequest.parse(DISCORD)).toEqual({ ...DISCORD, avatarUrl: null });
    expect(newRequest.safeParse({ ...DISCORD, avatarUrl: "https://cdn.discordapp.com/embed/avatars/3.png" }).success).toBe(true);
    expect(newRequest.parse({ ...DISCORD, username: "  kazuya ", avatarUrl: null })).toEqual({ ...DISCORD, avatarUrl: null });
  });

  it.each([
    "http://cdn.discordapp.com/avatars/1/a.png",
    "https://cdn.discordapp.com.evil.test/avatars/1/a.png",
    "https://cdn.discordapp.com@evil.test/a.png",
    "https://evil.test/https://cdn.discordapp.com/a.png",
    "https://cdn.discordapp.com/avatars/1/a.png?size=128&next=//evil.test",
    "https://cdn.discordapp.com/avatars/../a.svg",
    "https://cdn.discordapp.com/attachments/123456789012345678/a.png",
    "https://cdn.discordapp.com/embed/avatars/3.png\n",
    "javascript:alert(1)",
    `https://cdn.discordapp.com/${"a".repeat(300)}.png`,
  ])("refuses the avatar %s", (avatarUrl) => {
    expect(newRequest.safeParse({ ...DISCORD, avatarUrl }).success).toBe(false);
  });

  it("refuses a missing, empty or oversized username and a malformed ID", () => {
    expect(newRequest.safeParse({ identifier: DISCORD.identifier }).success).toBe(false);
    expect(newRequest.safeParse({ ...DISCORD, username: "  " }).success).toBe(false);
    expect(newRequest.safeParse({ ...DISCORD, username: "x".repeat(81) }).success).toBe(false);
    for (const hidden of ["\u202E", "\u200B", "\u0000", "\n"]) {
      expect(newRequest.safeParse({ ...DISCORD, username: `kaz${hidden}uya` }).success).toBe(false);
    }
    expect(newRequest.safeParse({ ...DISCORD, identifier: { $ne: "" } }).success).toBe(false);
  });
});

describe("checkBody", () => {
  it("takes an optional Discord profile", () => {
    expect(checkBody.parse({ type: "discord", identifier: DISCORD.identifier })).toEqual({
      type: "discord",
      identifier: DISCORD.identifier,
      avatarUrl: null,
    });
    expect(checkBody.parse({ type: "discord", ...DISCORD, avatarUrl: AVATAR })).toEqual({ type: "discord", ...DISCORD, avatarUrl: AVATAR });
  });

  it("refuses a bad avatar and ignores a profile on an e-mail", () => {
    expect(checkBody.safeParse({ type: "discord", ...DISCORD, avatarUrl: "https://evil.test/a.png" }).success).toBe(false);
    expect(checkBody.parse({ type: "email", identifier: "a@b.co", username: "x" })).toEqual({ type: "email", identifier: "a@b.co" });
  });
});

describe("acceptBody", () => {
  it("accepts the offered expiries only", () => {
    for (const expiresInDays of [7, 30, 90, null]) expect(acceptBody.safeParse({ expiresInDays }).success).toBe(true);
    expect(acceptBody.safeParse({ expiresInDays: 365 }).success).toBe(false);
    expect(acceptBody.safeParse({}).success).toBe(false);
  });
});
