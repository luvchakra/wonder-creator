import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nextPublishingRun, PUBLISHING_RUN_UTC_HOUR } from "./publish-options";

describe("the daily publishing run", () => {
  it("is the hour the server really runs", () => {
    const { crons } = JSON.parse(readFileSync(new URL("../../../apps/web/vercel.json", import.meta.url), "utf8")) as { crons: Array<{ path: string; schedule: string }> };
    expect(crons.find((c) => c.path === "/api/v1/jobs/run")?.schedule).toBe(`0 ${PUBLISHING_RUN_UTC_HOUR} * * *`);
  });

  it("is the first run at or after the time picked", () => {
    const run = (iso: string) => nextPublishingRun(new Date(iso)).toISOString();
    expect(run("2026-12-26T03:59:00Z")).toBe("2026-12-26T04:00:00.000Z");
    expect(run("2026-12-26T04:00:00Z")).toBe("2026-12-26T04:00:00.000Z");
    expect(run("2026-12-31T04:00:01Z")).toBe("2027-01-01T04:00:00.000Z");
  });
});
