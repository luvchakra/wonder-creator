import { describe, expect, it } from "vitest";
import { noticeDate, operator } from "./legal";

describe("operator", () => {
  it("names WonderApps and no address until the registered details are set", () => {
    expect(operator({})).toEqual({ name: "WonderApps", address: null });
    expect(operator({ WONDERCREATOR_LEGAL_NAME: " ", WONDERCREATOR_LEGAL_ADDRESS: "" })).toEqual({ name: "WonderApps", address: null });
  });
  it("uses the registered name and address once they are", () => {
    expect(operator({ WONDERCREATOR_LEGAL_NAME: " Example Ltd ", WONDERCREATOR_LEGAL_ADDRESS: "1 Example Road" })).toEqual({ name: "Example Ltd", address: "1 Example Road" });
  });
});

it("writes the version as a date", () => expect(noticeDate("2026-12-24")).toBe("24 December 2026"));
