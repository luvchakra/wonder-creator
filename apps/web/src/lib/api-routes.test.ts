import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Rules every API route must keep, read from the source, so a new route can't quietly skip them. A route on one of these
 * lists was put there on purpose; adding one is a decision to make in review.
 */
const API = path.resolve(__dirname, "../app/api");
const routes = readdirSync(API, { recursive: true, encoding: "utf8" })
  .filter((f) => path.basename(f) === "route.ts")
  .map((f) => ({ name: f.split(path.sep).join("/").replace(/\/route\.ts$/, ""), source: readFileSync(path.join(API, f), "utf8") }));
const named = (test: (source: string) => boolean) => routes.filter((r) => test(r.source)).map((r) => r.name).sort();

describe("API routes", () => {
  it("are all found", () => expect(routes.length).toBeGreaterThan(200));

  it("go through withApi, except the two background jobs, signed media links and the version (written at build time)", () => {
    expect(named((s) => !s.includes("withApi"))).toEqual(["v1/jobs/run", "v1/media/[id]", "v1/trend-runs/work", "version"]);
    expect(named((s) => s.includes("cronAuthorized(req)"))).toEqual(["v1/jobs/run", "v1/trend-runs/work"]);
  });

  it("don't export a handler that bypasses the wrapper", () => {
    const bare = /export (?:async )?function (?:GET|POST|PUT|PATCH|DELETE)\b/;
    expect(named((s) => s.includes("withApi") && bare.test(s))).toEqual([]);
  });

  it("are open to signed-out callers only where listed", () => {
    expect(named((s) => /public:\s*true/.test(s))).toEqual([
      "v1/auth-email",
      "v1/careers/jobs/[id]/applications",
      "v1/careers/status",
      "v1/contact",
      "v1/context-line",
      "v1/email-preferences/off",
      "v1/invites",
      "v1/payments/webhooks/razorpay",
      "v1/payments/webhooks/stripe",
      "v1/public/events",
      "v1/publications/[id]/metrics",
      "v1/shares/link/[token]/download",
      "v1/waitlist",
    ]);
  });

  it("read bodies through readJson and readForm, which refuse a broken one instead of failing", () => {
    expect(named((s) => s.includes(".formData()"))).toEqual([]);
    expect(named((s) => /\.json\(\)(?!\.catch)/.test(s.replace(/\bres(?:ponse)?\.json\(\)/g, "")))).toEqual([]);
  });
});
