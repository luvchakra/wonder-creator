import { afterEach, describe, expect, it } from "vitest";
import { cronAuthorized } from "./cron-auth";

const call = (authorization?: string) => cronAuthorized({ headers: new Headers(authorization === undefined ? {} : { authorization }) });

describe("cronAuthorized", () => {
  const before = process.env.CRON_SECRET;
  afterEach(() => {
    if (before === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = before;
  });
  it("only the secret opens it", () => {
    process.env.CRON_SECRET = "s3cret-value";
    expect(call("Bearer s3cret-value")).toBe(true);
    for (const wrong of [undefined, "", "Bearer ", "Bearer s3cret-valuE", "Bearer s3cret-value1", "Basic s3cret-value", "Bearer Bearer s3cret-value"]) expect(call(wrong)).toBe(false);
  });
  it("characters longer than a byte are a wrong secret, not a crash", () => {
    process.env.CRON_SECRET = "abc";
    expect(call("Bearer é\u00ff\u00fe")).toBe(false);
  });
  it("without a secret configured nobody gets in, with or without one", () => {
    for (const secret of [undefined, ""]) {
      if (secret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = secret;
      expect([call(), call("Bearer "), call("Bearer undefined")]).toEqual([false, false, false]);
    }
  });
});
