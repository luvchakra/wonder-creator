import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, cleanupTestCreators, loose } from "./helpers";

/** docs/coming-soon.md: the auth server itself turns people away while a door is closed, whichever way they come. */
const admin = adminClient();
const flags = loose(admin);
const made: string[] = [];
const password = `pw-${randomUUID()}1`;
const boss = `doors-boss-${randomUUID()}@wonder.test`;
const member = `doors-member-${randomUUID()}@wonder.test`;

const sql = (q: string) => {
  const container = execFileSync("docker", ["ps", "--filter", "name=supabase_db_", "--format", "{{.Names}}"]).toString().trim().split("\n")[0]!;
  execFileSync("docker", ["exec", container, "psql", "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-tAc", q], { stdio: ["ignore", "pipe", "pipe"] });
};
const set = async (name: "sign_in_open" | "sign_up_open", enabled: boolean) => expect((await flags.from("feature_flags").upsert({ name, enabled }, { onConflict: "name" })).error).toBeNull();
const account = async (email: string) => {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: "Door" } });
  expect(error).toBeNull();
  made.push(data.user!.id);
};
const signIn = (email: string, word = password) => anonClient().auth.signInWithPassword({ email, password: word });
const join = async (email: string) => {
  const r = await anonClient().auth.signUp({ email, password });
  if (r.data.user) made.push(r.data.user.id);
  return r;
};

beforeAll(async () => {
  await account(boss);
  await account(member);
  expect((await loose(admin).rpc("sign_in_admins_set", { p_emails: [` ${boss.toUpperCase()} `] })).error).toBeNull();
});
afterEach(async () => {
  await flags.from("feature_flags").delete().in("name", ["sign_in_open", "sign_up_open"]);
});
afterAll(async () => {
  for (const id of made) await admin.auth.admin.deleteUser(id);
  await cleanupTestCreators();
});

describe("the doors", () => {
  it("are open until someone closes them", async () => {
    expect((await signIn(member)).error).toBeNull();
    expect((await join(`doors-new-${randomUUID()}@wonder.test`)).error).toBeNull();
  });

  it("closed for sign-in: only an administrator gets in, and a wrong password is still a wrong password", async () => {
    await set("sign_in_open", false);
    const refused = await signIn(member);
    expect(refused.data.session).toBeNull();
    expect(refused.error).toMatchObject({ status: 403, message: "Coming soon. Sign-in isn’t open yet." });
    expect((await signIn(member, "not-the-password-1")).error?.code).toBe("invalid_credentials");
    expect((await signIn(boss)).data.session).not.toBeNull();
    // Nobody joins either: a new account would be signed in.
    expect((await join(`doors-new-${randomUUID()}@wonder.test`)).error?.message).toMatch(/^Coming soon\./);
  });

  it("refuses the link in an email the same way", async () => {
    await set("sign_in_open", false);
    const link = async (email: string) => (await admin.auth.admin.generateLink({ type: "recovery", email })).data.properties!.hashed_token;
    const use = async (email: string) => anonClient().auth.verifyOtp({ type: "recovery", token_hash: await link(email) });
    expect((await use(member)).error?.message).toMatch(/^Coming soon\./);
    expect((await use(boss)).data.session).not.toBeNull();
  });

  it("leave someone already signed in signed in", async () => {
    const c = anonClient();
    expect((await c.auth.signInWithPassword({ email: member, password })).error).toBeNull();
    await set("sign_in_open", false);
    expect((await c.auth.refreshSession()).data.session).not.toBeNull();
  });

  it("closed for sign-up only: people who have an account still get in", async () => {
    await set("sign_up_open", false);
    expect((await signIn(member)).error).toBeNull();
    const email = `doors-new-${randomUUID()}@wonder.test`;
    expect((await join(email)).error).toMatchObject({ status: 403, message: "Coming soon. New accounts aren’t open yet." });
  });
});

describe("the list of administrators", () => {
  it("can't be emptied, and only the server sets it", async () => {
    expect((await loose(admin).rpc("sign_in_admins_set", { p_emails: [" ", "nobody"] })).error?.code).toBe("22023");
    expect((await loose(anonClient()).rpc("sign_in_admins_set", { p_emails: ["a@b.co"] })).error?.code).toBe("42501");
  });
});

describe("the waitlist", () => {
  it("is the server's alone, and holds only plain addresses", async () => {
    const list = loose(admin).from("waitlist");
    expect((await loose(anonClient()).from("waitlist").insert({ email: "a@b.co" })).error?.code).toBe("42501");
    expect((await loose(anonClient()).from("waitlist").select("email")).error?.code).toBe("42501");
    for (const bad of ["=cmd()@b.co", "A@b.co", "a,b@c.co", "nobody"]) expect((await list.insert({ email: bad })).error?.code, bad).toBe("23514");
  });
});

describe("pilot users", () => {
  const db = loose(admin);
  const invites: string[] = [];
  const invite = async (v: Record<string, unknown> = {}) => {
    const token = randomUUID().replaceAll("-", "");
    const { data, error } = await db.from("pilot_invites").insert({ token, name: "Test pilots", ...v }).select("id").single();
    expect(error).toBeNull();
    invites.push((data as unknown as { id: string }).id);
    return token;
  };
  const place = async (token: string, email: string) => (await db.rpc("pilot_invite_use", { p_token: token, p_email: email })).data;
  const someone = () => `pilot-${randomUUID()}@wonder.test`;
  afterAll(async () => {
    await db.from("pilot_users").delete().in("invite_id", invites);
    sql(`delete from public.pilot_invites where id in (${invites.map((i) => `'${i}'`).join(",")})`);
  });

  it("join by a link while the doors are closed, and sign in later, even with a new address", async () => {
    await set("sign_in_open", false);
    const email = someone();
    expect((await join(email)).error?.message).toMatch(/^Coming soon\./);
    expect(await place(await invite(), ` ${email.toUpperCase()}`)).toBe("ok");
    const joined = await join(email);
    expect(joined.error).toBeNull();
    expect((await signIn(email)).data.session).not.toBeNull();
    const { data } = await db.from("pilot_users").select("user_id").eq("email", email).single();
    expect(data).toEqual({ user_id: joined.data.user!.id });
    // The place is the account's, so a new address keeps it, and nobody else gets in with the old one.
    const moved = someone();
    expect((await admin.auth.admin.updateUserById(joined.data.user!.id, { email: moved, email_confirm: true })).error).toBeNull();
    expect((await signIn(moved)).data.session).not.toBeNull();
    expect((await join(email)).error?.message).toMatch(/^Coming soon\./);
    // Taken off the pilot: the next sign-in is refused.
    await db.from("pilot_users").delete().eq("email", email);
    expect((await signIn(moved)).error?.message).toMatch(/^Coming soon\./);
  });

  it("a deleted account leaves no trace of the pilot", async () => {
    const email = someone();
    await place(await invite(), email);
    const id = (await join(email)).data.user!.id;
    await admin.auth.admin.deleteUser(id);
    expect((await db.from("pilot_users").select("email").eq("email", email)).data).toEqual([]);
  });

  it("a link that is off, over or unknown lets nobody in", async () => {
    expect(await place(await invite({ active: false }), someone())).toBe("off");
    expect(await place(await invite({ ends_at: new Date(Date.now() - 1000).toISOString() }), someone())).toBe("ended");
    expect(await place("x".repeat(24), someone())).toBe("off");
  });

  it("keeps the limit when everyone comes at once; the same person twice takes one place", async () => {
    const token = await invite({ max_people: 3 });
    const first = someone();
    const answers = await Promise.all([first, first, ...Array.from({ length: 6 }, someone)].map((e) => place(token, e)));
    expect(answers.filter((a) => a === "full").length).toBeGreaterThanOrEqual(4);
    const { count } = await db.from("pilot_users").select("email, pilot_invites!inner(token)", { count: "exact", head: true }).eq("pilot_invites.token", token);
    expect(count).toBe(3);
  });
});
