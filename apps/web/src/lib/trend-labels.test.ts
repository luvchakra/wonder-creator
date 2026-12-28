import { describe, expect, it } from "vitest";
import { missingPlatformNote, onlySearched, searchedPlatforms } from "./trend-labels";

describe("which platforms the trends page names", () => {
  it("names only what is connected", () => {
    expect(searchedPlatforms({ youtube: true, instagram: false })).toBe("YouTube");
    expect(searchedPlatforms({ youtube: true, instagram: true })).toBe("YouTube and Instagram");
    expect(searchedPlatforms({ youtube: false, instagram: false })).toBe("");
    expect(onlySearched({ youtube: true, instagram: false })).toMatch(/YouTube only\. Instagram isn't searched/);
    expect(onlySearched({ youtube: false, instagram: true })).toMatch(/Instagram only/);
    expect(onlySearched({ youtube: true, instagram: true })).toBeNull();
  });

  it("says why a finished list has one platform", () => {
    expect(missingPlatformNote({ youtube: "ok", instagram: "not_connected" })).toMatch(/Instagram isn't searched/);
    expect(missingPlatformNote({ youtube: "ok", instagram: "failed" })).toMatch(/Instagram didn't answer/);
    expect(missingPlatformNote({ youtube: "ok", instagram: "empty" })).toMatch(/Nothing was found on Instagram/);
    expect(missingPlatformNote({ youtube: "failed", instagram: "ok" })).toMatch(/YouTube didn't answer/);
    expect(missingPlatformNote({ youtube: "ok", instagram: "ok" })).toBeNull();
    expect(missingPlatformNote({ youtube: "removed", instagram: "not_connected" })).toBeNull();
  });
});
