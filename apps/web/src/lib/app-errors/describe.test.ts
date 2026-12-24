import { describe, expect, it } from "vitest";
import { cleanDetail, failureOf, failureTitle, pageRoute, routePattern } from "./describe";

const ID = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
const hash = (s: string) => s;

describe("where it broke", () => {
  it("takes ids and names out of an address", () => {
    expect(routePattern(`/api/v1/books/${ID}/pages`)).toBe("/api/v1/books/[id]/pages");
    expect(routePattern("/api/v1/public/asha%20rao", { handle: "asha rao" })).toBe("/api/v1/public/[handle]");
    expect(routePattern("/api/v1/x/a/b", { path: ["a", "b"] })).toBe("/api/v1/x/[path]/[path]");
    expect(routePattern("/api/v1/x/%E0%A4%A")).toBe("/api/v1/x/%E0%A4%A");
  });
  it("turns a page's file into its address", () => {
    expect(pageRoute("/app/(studio)/creations/[id]/page")).toBe("/creations/[id]");
    expect(pageRoute("/(studio)/creations/[id]")).toBe("/creations/[id]");
    expect(pageRoute("/(studio)")).toBe("/");
  });
});

describe("what it said", () => {
  it("drops what a person may have written, and keeps the names of code", () => {
    expect(cleanDetail(`duplicate value "my secret poem" for asha@example.com at https://x.example/a?t=1 id ${ID} 9876543210`)).toBe("duplicate value […] for [email] at [link] id [id] [n]");
    expect(cleanDetail("Cannot read properties of undefined (reading 'map')")).toBe("Cannot read properties of undefined (reading 'map')");
    expect(cleanDetail('column "foo_bar" does not exist')).toBe('column "foo_bar" does not exist');
    expect(cleanDetail(`535 rejected ${"x".repeat(80)}`)).toBe("535 rejected […]");
    expect(cleanDetail("a b ".repeat(200)).length).toBe(300);
  });
});

describe("one kind of failure", () => {
  it("is the same for different people and things", () => {
    const a = failureOf("api.unhandled", { route: `/api/v1/books/${ID}`, error: `row ${ID} missing`, requestId: "r1" }, hash);
    const b = failureOf("api.unhandled", { route: "/api/v1/books/00000000-0000-4000-8000-000000000000", error: "row 00000000-0000-4000-8000-000000000000 missing", requestId: "r2" }, hash);
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.ref).toBe("r1");
  });
  it("has a plain title", () => {
    expect(failureTitle("page.failed", null)).toBe("A page didn’t load");
    expect(failureTitle("api.error", "provider_failed: 500")).toBe("A connected service failed");
    expect(failureTitle("alerts.test", null)).toBe("Test alert, nothing is broken");
    expect(failureTitle("anything", null)).toBe("Something failed");
  });
});
