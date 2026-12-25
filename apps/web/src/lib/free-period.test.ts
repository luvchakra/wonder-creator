import { describe, expect, it } from "vitest";
import { freePeriodOn } from "./free-period";

describe("the free period", () => {
  it("lasts through 31 March 2027 wherever someone is, then ends", () => {
    expect(freePeriodOn(new Date("2026-12-25T00:00:00Z"))).toBe(true);
    expect(freePeriodOn(new Date("2027-03-31T23:59:00+05:30"))).toBe(true);
    expect(freePeriodOn(new Date("2027-03-31T23:59:00-10:00"))).toBe(true);
    expect(freePeriodOn(new Date("2027-04-02T00:00:00+05:30"))).toBe(false);
  });
});
