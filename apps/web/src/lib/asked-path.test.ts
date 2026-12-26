import { describe, expect, it } from "vitest";
import { withWayBack } from "./asked-path";

describe("withWayBack", () => {
  it("keeps the page that was asked for, with its query", () => {
    expect(withWayBack("/sign-in", "/messages/1?tab=a&b=c")).toBe("/sign-in?next=%2Fmessages%2F1%3Ftab%3Da%26b%3Dc");
    expect(withWayBack("/sign-in/verify", "/rooms")).toBe("/sign-in/verify?next=%2Frooms");
  });
  it("adds nothing for Home, the sign-in pages, or an address that isn't ours", () => {
    for (const p of [null, undefined, "", "/", "/sign-in", "/sign-in?next=%2F", "/sign-in/verify", "//evil.example", "/\\evil.example", "https://evil.example", `/${"a".repeat(2_000)}`]) expect(withWayBack("/sign-in", p), String(p)).toBe("/sign-in");
  });
});
