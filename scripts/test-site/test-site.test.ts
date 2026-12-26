import { describe, expect, it } from "vitest";
import { PEOPLE } from "./seed.mjs";
import { LIVE_REF, SUPABASE_URL, TEST_REF, assertTestProject, pendingMigrations } from "./supabase.mjs";
import { filesToSend, mergeAdmins, siteEnv } from "./vercel.mjs";

describe("the test site's tools", () => {
  it("only ever write to the test database", () => {
    expect(TEST_REF).not.toBe(LIVE_REF);
    expect(() => assertTestProject(LIVE_REF)).toThrow(/Refusing/);
    expect(() => assertTestProject(TEST_REF)).not.toThrow();
  });

  it("apply what's missing in filename order, and nothing twice", () => {
    expect(pendingMigrations(["20260102000002_b.sql", "20260101000001_a.sql", "notes.md"], ["20260101000001_a.sql"])).toEqual(["20260102000002_b.sql"]);
    expect(() => pendingMigrations(["fix.sql"], [])).toThrow(/Unexpected/);
  });

  it("give the site no paid AI, email, payment or live keys", () => {
    const env = siteEnv({ publishable: "p", secret: "s", adminEmail: PEOPLE.admin.email, cronSecret: "c" });
    expect(env.WONDERCREATOR_AI_PROVIDER).toBe("offline");
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe(SUPABASE_URL);
    expect(Object.keys(env).filter((k) => /SMTP|STRIPE|RAZORPAY|LIVEKIT|GOOGLE|API_KEY|VIDEO|IMAGE/.test(k))).toEqual([]);
    expect(JSON.stringify(env)).not.toContain(LIVE_REF);
  });

  it("send what the build needs, and no docs, tests or links", () => {
    const blob = "a".repeat(40);
    const tree = [`100644 blob ${blob}\tapps/web/a b.ts`, `100755 blob ${blob}\tapps/web/scripts/x.sh`, `120000 blob ${blob}\tlink`, `100644 blob ${blob}\tdocs/a.md`, `100644 blob ${blob}\te2e/a.spec.ts`, ""].join("\0");
    expect(filesToSend(tree).map((f) => [f.file, f.mode])).toEqual([["apps/web/a b.ts", 0o100644], ["apps/web/scripts/x.sh", 0o100755]]);
  });

  it("keep every administrator when settings are saved again", () => {
    expect(mergeAdmins("a@example.com, B@example.com", "a@example.com")).toBe("a@example.com,b@example.com");
    expect(mergeAdmins("", undefined, "a@example.com")).toBe("a@example.com");
  });

  it("only make up people whose email can't reach anyone", () => {
    for (const p of Object.values(PEOPLE)) expect(p.email).toMatch(/@example\.com$/);
  });
});
