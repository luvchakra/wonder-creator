import { describe, expect, it } from "vitest";
import { NOTICE_VERSION, TERMS_VERSION, consentDue, consentNeeded } from "./privacy-options";

const agreed = (terms: string, notice: string, over: Partial<Record<string, boolean>> = {}) =>
  [["terms", terms], ["age_confirmation", terms], ["privacy_notice", notice]].map(([purpose, notice_version]) => ({ purpose: purpose!, notice_version: notice_version!, granted: over[purpose!] ?? true }));

describe("what must still be agreed to", () => {
  it("nothing once all is agreed at the current versions, whenever the Terms were agreed since they last changed", () => {
    for (const terms of [TERMS_VERSION, NOTICE_VERSION]) expect(consentDue(agreed(terms, NOTICE_VERSION))).toBeNull();
  });
  it("only the notice when only the notice is newer", () => {
    expect(consentDue(agreed(TERMS_VERSION, "2026-12-28"))).toBe("notice");
    expect(consentDue(agreed(TERMS_VERSION, NOTICE_VERSION, { privacy_notice: false }))).toBe("notice");
    expect(consentNeeded(agreed(TERMS_VERSION, "2026-12-28"))).toBe(true);
  });
  it("everything for someone new, or whose Terms or age declaration are older or withdrawn", () => {
    expect(consentDue([])).toBe("all");
    expect(consentDue(agreed("2026-10-02", NOTICE_VERSION))).toBe("all");
    expect(consentDue(agreed(TERMS_VERSION, NOTICE_VERSION, { terms: false }))).toBe("all");
    expect(consentDue(agreed(TERMS_VERSION, NOTICE_VERSION, { age_confirmation: false }))).toBe("all");
  });
  it("the Terms never carry a later date than the notice shown with them", () => expect(TERMS_VERSION <= NOTICE_VERSION).toBe(true));
});
