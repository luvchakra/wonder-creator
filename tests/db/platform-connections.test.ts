import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, cleanupTestCreators, createTestCreator, expectOk, loose, type TestCreator } from "./helpers";

const admin = adminClient();
let a: TestCreator;
// A made-up key: repeated characters, so it reads (and scans) as a fixture, not a secret.
const KEY = `AIza${"x".repeat(31)}wxyz`;

beforeAll(async () => {
  a = await createTestCreator("platformA");
});
afterAll(async () => {
  await admin.rpc("platform_connection_clear", { p_creator: a.creatorId, p_name: "youtube_api_key" });
  await cleanupTestCreators();
});

describe("Platform connections", () => {
  it("only the server (service role) can store, read or clear them, and nobody signed in can see the rows", async () => {
    for (const fn of ["platform_connection_store", "platform_connection_values", "platform_connection_clear"] as const) {
      const res = await loose(a.client).rpc(fn, { p_creator: a.creatorId, p_name: "youtube_api_key", p_value: KEY, p_display: "••••wxyz" });
      expect(res.error, fn).not.toBeNull();
    }
    expect((await loose(a.client).from("platform_connections").insert({ name: "youtube_api_key", vault_secret_id: a.creatorId, display: "x" })).error).not.toBeNull();
    expect((await loose(a.client).from("platform_connections").select("*")).data ?? []).toEqual([]);
  });

  it("keeps the value encrypted in Vault, only its mask beside it, and audits who saved it", async () => {
    const saved = expectOk(await admin.rpc("platform_connection_store", { p_creator: a.creatorId, p_name: "youtube_api_key", p_value: KEY, p_display: "••••wxyz" }));
    expect(saved[0]).toMatchObject({ name: "youtube_api_key", display: "••••wxyz" });
    expect(JSON.stringify(expectOk(await admin.from("platform_connections").select("*")))).not.toContain(KEY);
    const values = expectOk(await admin.rpc("platform_connection_values"));
    expect(values.find((v) => v.name === "youtube_api_key")?.value).toBe(KEY);
    // Replacing keeps one row and one secret.
    expectOk(await admin.rpc("platform_connection_store", { p_creator: a.creatorId, p_name: "youtube_api_key", p_value: KEY, p_display: "••••wxyz" }));
    expect(expectOk(await admin.from("platform_connections").select("name").eq("name", "youtube_api_key"))).toHaveLength(1);
    const audit = expectOk(await admin.from("audit_logs").select("action, metadata").eq("actor_creator_id", a.creatorId).eq("action", "admin.platform_connection_saved"));
    expect(audit).toHaveLength(2);
    expect(JSON.stringify(audit)).not.toContain(KEY);
  });

  it("refuses unknown names and malformed values", async () => {
    expect((await admin.rpc("platform_connection_store", { p_creator: a.creatorId, p_name: "stripe_secret", p_value: KEY, p_display: "x" })).error).not.toBeNull();
    expect((await admin.rpc("platform_connection_store", { p_creator: a.creatorId, p_name: "video_model", p_value: "has space", p_display: "x" })).error?.code).toBe("22023");
  });

  it("clears the value and its secret, and audits that too", async () => {
    expectOk(await admin.rpc("platform_connection_clear", { p_creator: a.creatorId, p_name: "youtube_api_key" }));
    expect(expectOk(await admin.rpc("platform_connection_values")).find((v) => v.name === "youtube_api_key")).toBeUndefined();
    expect(expectOk(await admin.from("audit_logs").select("action").eq("actor_creator_id", a.creatorId).eq("action", "admin.platform_connection_cleared"))).toHaveLength(1);
  });

  it("takes a Grievance Officer's name with spaces, on one line", async () => {
    const value = "Example Person, help@example.com";
    const store = (p_value: string) => admin.rpc("platform_connection_store", { p_creator: a.creatorId, p_name: "grievance_officer", p_value, p_display: value });
    for (const bad of ["two\nlines", "a\ttab"]) expect((await store(bad)).error?.code).toBe("22023");
    expectOk(await store(value));
    expect(expectOk(await admin.rpc("platform_connection_values")).find((v) => v.name === "grievance_officer")?.value).toBe(value);
    expectOk(await admin.rpc("platform_connection_clear", { p_creator: a.creatorId, p_name: "grievance_officer" }));
  });

  it("takes the app's own Gemini keys", async () => {
    for (const name of ["gemini_api_key", "gemini_image_api_key"]) {
      expectOk(await admin.rpc("platform_connection_store", { p_creator: a.creatorId, p_name: name, p_value: KEY, p_display: "••••wxyz" }));
      expectOk(await admin.rpc("platform_connection_clear", { p_creator: a.creatorId, p_name: name }));
    }
  });
});
