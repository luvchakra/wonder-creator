import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

const app = join(__dirname, "../app");
const find = (dir: string, name: string) => (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(name)).map((f) => join(dir, f));

/** Platform admin and Settings are two places with two permissions (docs/platform-admin.md). */
describe("platform admin", () => {
  it("checks for an administrator on every page, before anything else is read", () => {
    const pages = find(join(app, "(studio)/admin"), "page.tsx");
    expect(pages.length).toBeGreaterThanOrEqual(7);
    for (const p of pages) expect(readFileSync(p, "utf8"), p).toMatch(/export default async function \w+\([^\n]*\) \{\n  (const \{[^}]*\} = )?await requireAdminSession\(\);/);
  });

  it("checks for an administrator in every handler of its API", () => {
    const routes = find(join(app, "api/v1/admin"), "route.ts");
    expect(routes.length).toBeGreaterThanOrEqual(8);
    for (const r of routes) {
      const source = readFileSync(r, "utf8");
      const handlers = source.match(/export const (GET|POST|PUT|PATCH|DELETE)\b/g) ?? [];
      expect(handlers.length, r).toBeGreaterThan(0);
      expect(source.match(/await requirePlatformAdmin\(db\)/g)?.length, r).toBe(handlers.length);
    }
  });

  it("leaves nothing of itself in a creator's Settings", () => {
    const settings = join(app, "(studio)/settings");
    for (const f of [...find(settings, ".tsx"), ...find(settings, ".ts")]) expect(readFileSync(f, "utf8"), f).not.toMatch(/platformAdmin|adminEmail|requireAdminSession|serviceClient|["'`/]admin\//i);
  });

  it("keeps the old addresses working", async () => {
    const moved = await nextConfig.redirects!();
    for (const page of ["connections", "careers", "reports", "privacy-requests", "feedback", "errors"]) {
      expect(moved).toContainEqual({ source: `/settings/${page}`, destination: `/admin/${page}`, permanent: true });
      expect(existsSync(join(app, `(studio)/admin/${page}/page.tsx`)), page).toBe(true);
      expect(existsSync(join(app, `(studio)/settings/${page}`)), page).toBe(false);
    }
  });
});
