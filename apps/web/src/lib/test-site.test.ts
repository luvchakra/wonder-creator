import { describe, expect, it } from "vitest";
import { isTestSite } from "./test-site";

describe("isTestSite", () => {
  it("is off unless switched on, so the live site never says it's a test", () => {
    expect(isTestSite({})).toBe(false);
    expect(isTestSite({ WONDERCREATOR_TEST_SITE: "" })).toBe(false);
    expect(isTestSite({ WONDERCREATOR_TEST_SITE: "off" })).toBe(false);
    expect(isTestSite({ WONDERCREATOR_TEST_SITE: " On " })).toBe(true);
  });
});
