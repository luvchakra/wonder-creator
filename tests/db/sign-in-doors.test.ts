import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, cleanupTestCreators, loose } from "./helpers";

/** docs/coming-soon.md: the auth server itself turns people away while a door is closed, whichever way they come. */
const admin = adminClient();
const flags = loose(admin);
const made: string[] = [];
const password = `pw-${randomUUID()}1`;
const boss = `doors-boss-${randomUUID()}@wonder.test`;
const member = `doors-member-${randomUUID()}@wonder.test`;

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
