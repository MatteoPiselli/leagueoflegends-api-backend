import type { Request } from "express";
import { callerKey } from "../../../src/middlewares/rate-limit";

function req(headers: Record<string, string>, ip = "203.0.113.7") {
  return { ip, get: (name: string) => headers[name.toLowerCase()] } as unknown as Request;
}

describe("callerKey", () => {
  it("uses the user forwarded by Next", () => {
    expect(callerKey(req({ "x-user-id": "discord:123456789012345678" }))).toBe("user:discord:123456789012345678");
  });

  it("falls back to the IP when no user is forwarded", () => {
    expect(callerKey(req({}))).toBe("ip:203.0.113.7");
  });

  it("ignores a malformed user header", () => {
    expect(callerKey(req({ "x-user-id": "bad value with spaces" }))).toBe("ip:203.0.113.7");
  });

  it("groups IPv6 addresses by /56", () => {
    expect(callerKey(req({}, "2001:db8:abcd:12ff::1"))).toBe(callerKey(req({}, "2001:db8:abcd:1200::2")));
  });
});
