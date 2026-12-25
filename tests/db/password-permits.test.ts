import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, cleanupTestCreators, createTestCreator, PUBLISHABLE_KEY, SUPABASE_URL } from "./helpers";

/** docs/security.md: the auth server alone would let any signed-in session set a new password (CREATOR-30). */
const admin = adminClient();
const NEXT = "a-quiet-harbour-2026";
const extra: string[] = [];

const opens = async (email: string, password: string) => !(await anonClient().auth.signInWithPassword({ email, password })).error;
const allow = async (user: string) => expect((await admin.rpc("account_allow_password_change", { p_user: user })).error).toBeNull();

/** A session opened from an emailed link, for a new account with or without a password. */
async function viaLink(kind: "signup" | "recovery", withPassword: boolean) {
  const email = `link-${randomUUID()}@wonder.test`;
  const made = kind === "signup" ? await admin.auth.admin.generateLink({ type: "signup", email, password: `pw-${randomUUID()}` }) : withPassword ? await admin.auth.admin.createUser({ email, password: `pw-${randomUUID()}`, email_confirm: true }) : await admin.auth.admin.generateLink({ type: "invite", email });
  const id = made.data.user!.id;
  extra.push(id);
  if (!withPassword) await admin.auth.admin.updateUserById(id, { email_confirm: true });
  const link = kind === "signup" ? made : await admin.auth.admin.generateLink({ type: "recovery", email });
  const client = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const token = (link.data as unknown as { properties: { hashed_token: string } }).properties.hashed_token;
  expect((await client.auth.verifyOtp({ token_hash: token, type: kind })).error).toBeNull();
  return { client, email, id };
}

afterAll(async () => {
  for (const id of extra) await admin.auth.admin.deleteUser(id);
  await cleanupTestCreators();
});

describe("a password changes only with the server's permit", () => {
  it("refuses every kind of session that asks the auth server directly", async () => {
    const ana = await createTestCreator("ana");
    const people = [ana, await viaLink("signup", true), await viaLink("recovery", true), await viaLink("recovery", false)];
    for (const p of people) {
      expect((await p.client.auth.updateUser({ password: NEXT })).error).not.toBeNull();
      expect(await opens(p.email, NEXT)).toBe(false);
    }
  });

  it("lets one change through, for that person only", async () => {
    const [ana, ben] = [await viaLink("recovery", true), await viaLink("recovery", false)];
    await allow(ana.id);
    expect((await ben.client.auth.updateUser({ password: NEXT })).error).not.toBeNull();
    expect((await ana.client.auth.updateUser({ password: NEXT })).error).toBeNull();
    expect(await opens(ana.email, NEXT)).toBe(true);
    expect((await ana.client.auth.updateUser({ password: `${NEXT}-again` })).error).not.toBeNull();
    // A first password, for someone who joined with Google.
    await allow(ben.id);
    expect((await ben.client.auth.updateUser({ password: NEXT })).error).toBeNull();
    expect(await opens(ben.email, NEXT)).toBe(true);
  });

  it("can't be granted by the person, and leaves other account changes alone", async () => {
    const ana = await createTestCreator("ana");
    expect((await ana.client.rpc("account_allow_password_change", { p_user: ana.userId })).error).not.toBeNull();
    expect((await anonClient().rpc("account_allow_password_change", { p_user: ana.userId })).error).not.toBeNull();
    expect((await ana.client.auth.updateUser({ data: { display_name: "Ana" } })).error).toBeNull();
  });
});
