import { describe, expect, it } from "vitest";
import { sameSite } from "./enter-app";

const at = (p: string) => sameSite(p, "https://app.example");

describe("sameSite", () => {
  it("keeps a page of ours, with its query and hash", () => {
    expect(at("/")).toBe("/");
    expect(at("/creations/1?tab=a#b")).toBe("/creations/1?tab=a#b");
    expect(at("/sign-in/verify?next=%2Freset-password")).toBe("/sign-in/verify?next=%2Freset-password");
  });
  it("goes Home for anything the browser would read as another site", () => {
    for (const p of ["//evil.example", "/\\evil.example", "/\t/evil.example", "https://evil.example", "javascript:alert(1)", "", "evil"]) expect(at(p), p).toBe("/");
  });
  // Joined paths that start with two slashes would be read as an address again.
  it("never answers with a path that starts with two slashes", () => {
    for (const p of ["/.//evil.example", "/a/..//evil.example"]) expect(at(p).startsWith("//"), p).toBe(false);
  });
});
