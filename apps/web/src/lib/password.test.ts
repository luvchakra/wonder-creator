import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./supabase/service", () => ({ serviceClient: () => ({}) }));
const { openedFromRecentLink } = await import("./password");

describe("openedFromRecentLink", () => {
  const now = Date.UTC(2026, 11, 25);
  const at = (method: string, minutesAgo: number) => ({ method, timestamp: now / 1000 - minutesAgo * 60 });

  it("accepts a session opened from an emailed link in the last hour, with or without a two-step code after it", () => {
    expect(openedFromRecentLink([at("otp", 5)], now)).toBe(true);
    expect(openedFromRecentLink([at("totp", 1), at("otp", 59)], now)).toBe(true);
  });

  it("refuses an older link, any other way of signing in, and anything malformed", () => {
    expect(openedFromRecentLink([at("otp", 61)], now)).toBe(false);
    expect(openedFromRecentLink([at("password", 1)], now)).toBe(false);
    expect(openedFromRecentLink([at("oauth", 1), at("totp", 1)], now)).toBe(false);
    for (const amr of [undefined, null, [], ["otp"], [null], [{ method: "otp" }], "otp"]) expect(openedFromRecentLink(amr, now)).toBe(false);
  });
});
