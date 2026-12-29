import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import { NOTICE_VERSION } from "../../packages/creator-identity/src/privacy-options";
import { adminClient, anonClient, cleanupTestCreators, createTestCreator, expectDenied, expectOk, loose } from "./helpers";

/** docs/member-sources.md (CREATOR-84): saved once, checked by the database, and read by the portal as totals only; and the portal's list of members. */
const admin = adminClient();
const rows = loose(admin);
const extra: string[] = [];
const YT = { source: "youtube", medium: "video", campaign: "ww-p1", landing: "home" };
type Joined = typeof YT;

async function signUp(join: unknown) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "signup", email: `src-${randomUUID()}@wonder.test`, password: `pw-${randomUUID()}`, options: { data: { display_name: "Src", join_source: join } } });
  expect(error).toBeNull();
  extra.push(data.user!.id);
  const { data: c } = await admin.from("creators").select("id").eq("user_id", data.user!.id).single();
  return { userId: data.user!.id, creatorId: c!.id };
}
const saved = async (creatorId: string) => (await rows.from("member_sources").select("source, medium, campaign, landing").eq("creator_id", creatorId).maybeSingle()).data as Joined | null;
const args = (j: Joined) => ({ p_source: j.source, p_medium: j.medium, p_campaign: j.campaign, p_landing: j.landing });
const sql = (q: string) => {
  const container = execFileSync("docker", ["ps", "--filter", "name=supabase_db_", "--format", "{{.Names}}"]).toString().trim().split("\n")[0];
  return execFileSync("docker", ["exec", container, "psql", "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-tAc", q], { stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
};

afterAll(async () => {
  for (const id of extra) await admin.auth.admin.deleteUser(id);
  await cleanupTestCreators();
});

describe("an email sign-up", () => {
  it("saves what came with it, and keeps it out of the account's own details", async () => {
    const m = await signUp(YT);
    expect(await saved(m.creatorId)).toEqual(YT);
    const { data } = await admin.auth.admin.getUserById(m.userId);
    expect(data.user!.user_metadata).toMatchObject({ display_name: "Src" });
    expect(data.user!.user_metadata).not.toHaveProperty("join_source");
  });

  it("leaves bad tags empty and an unknown page as other", async () => {
    for (const bad of ["You Tube", "a".repeat(100), "a@b.co"]) {
      expect(await saved((await signUp({ source: "youtube", medium: bad, campaign: bad, landing: bad })).creatorId)).toEqual({ source: "youtube", medium: "", campaign: "", landing: "other" });
    }
  });

  it("goes on whatever is sent, and saves nothing it can't read", async () => {
    for (const odd of [{ source: "someone@example.com" }, "text", 7, [], {}, null]) expect(await saved((await signUp(odd)).creatorId)).toBeNull();
  });
});

describe("a first Google sign-in", () => {
  it("is saved once; a later link changes nothing", async () => {
    const c = await createTestCreator("srcOnce");
    expect((await c.client.rpc("record_member_source", args(YT))).error).toBeNull();
    expect((await c.client.rpc("record_member_source", args({ ...YT, source: "reddit" }))).error).toBeNull();
    await c.client.auth.updateUser({ data: { join_source: { ...YT, source: "x" } } });
    expect(await saved(c.creatorId)).toEqual(YT);
  });

  it("is refused for an account more than a day old, and signed out", async () => {
    const c = await createTestCreator("srcOld");
    sql(`update auth.users set created_at = now() - interval '25 hours' where id = '${c.userId}'`);
    await c.client.rpc("record_member_source", args(YT));
    expect(await saved(c.creatorId)).toBeNull();
    expectDenied(await anonClient().rpc("record_member_source", args(YT)), "42501");
  });

  it("saves nothing while the switch is off", async () => {
    const c = await createTestCreator("srcOff");
    expectOk(await rows.from("feature_flags").upsert({ name: "member_sources_enabled", enabled: false }).select());
    try {
      await c.client.rpc("record_member_source", args(YT));
      expect(await saved(c.creatorId)).toBeNull();
      expect(await saved((await signUp(YT)).creatorId)).toBeNull();
    } finally {
      await rows.from("feature_flags").delete().eq("name", "member_sources_enabled");
    }
  });
});

describe("the record", () => {
  it("is read by its own creator alone, written by nobody, and goes with the account", async () => {
    const [a, b] = await Promise.all([createTestCreator("srcA"), createTestCreator("srcB")]);
    await a.client.rpc("record_member_source", args(YT));
    const [mine, theirs] = [loose(a.client), loose(b.client)];
    expect((await mine.from("member_sources").select("source")).data).toEqual([{ source: "youtube" }]);
    expect((await theirs.from("member_sources").select("source")).data).toEqual([]);
    expectDenied(await mine.from("member_sources").update({ source: "x" }).eq("creator_id", a.creatorId), "42501");
    expectDenied(await mine.from("member_sources").delete().eq("creator_id", a.creatorId), "42501");
    expectDenied(await theirs.from("member_sources").insert({ creator_id: b.creatorId, source: "x" }), "42501");
    await admin.auth.admin.deleteUser(a.userId);
    expect(await saved(a.creatorId)).toBeNull();
  });
});

describe("the portal's view", () => {
  const asPortal = (q: string) => sql(`set role wonderapps_dashboard; ${q}`).split("\n").slice(1).join("\n");
  const total = (campaign: string) => asPortal(`select coalesce(sum(members), 0) from wonderapps_dashboard.new_members_by_source where campaign = '${campaign}'`);

  /** A member with an ordinary address; the tests' own `.test` addresses are left out on purpose. */
  async function member(campaign: string, domain = "wonder-members.dev") {
    const m = await signUp({ ...YT, campaign });
    sql(`update auth.users set email = '${randomUUID()}@${domain}' where id = '${m.userId}'`);
    return { ...m, confirm: () => sql(`update auth.users set email_confirmed_at = '2026-12-27 20:00+00' where id = '${m.userId}'`) };
  }
  const campaign = () => `t-${randomUUID()}`.slice(0, 40);

  it("counts an email sign-up once it is confirmed, on that day in India", async () => {
    const c = campaign();
    const m = await member(c);
    expect(total(c)).toBe("0");
    m.confirm();
    expect(asPortal(`select day, source, medium, landing, members from wonderapps_dashboard.new_members_by_source where campaign = '${c}'`)).toBe("2026-12-28|youtube|video|home|1");
  });

  it("counts a member with no record as unknown", async () => {
    const unknown = () => Number(asPortal("select coalesce(sum(members), 0) from wonderapps_dashboard.new_members_by_source where source = 'unknown' and day = '2026-12-28'"));
    const before = unknown();
    const m = await member(campaign());
    await rows.from("member_sources").delete().eq("creator_id", m.creatorId);
    m.confirm();
    expect(unknown()).toBe(before + 1);
  });

  it("leaves out test addresses and the accounts on the list", async () => {
    const c = campaign();
    for (const domain of ["example.com", "mail.example.org", "Example.net", "a.test", "b.invalid", "c.localhost", "d.example"]) (await member(c, domain)).confirm();
    expect(total(c)).toBe("0");
    const [a, b, kept] = [await member(c), await member(c), await member(c, "myexample.com")];
    for (const m of [a, b, kept]) m.confirm();
    expect(total(c)).toBe("3");
    sql(`insert into wonderapps_dashboard.excluded_accounts (account_id, note) values ('${a.creatorId}', 'test'), ('${b.userId}', 'test')`);
    expect(total(c)).toBe("1");
    sql(`delete from wonderapps_dashboard.excluded_accounts where account_id in ('${a.creatorId}', '${b.userId}')`);
  });

  it("leaves out our own addresses in either case, by both ids, and nobody whose address only looks similar", async () => {
    const c = campaign();
    const domain = `own-${randomUUID()}.dev`;
    const [plain, plus, similar] = [await member(c), await member(c), await member(c)];
    sql(`update auth.users set email = 'Maker@${domain}' where id = '${plain.userId}'; update auth.users set email = 'maker+try1@${domain}' where id = '${plus.userId}'; update auth.users set email = 'maker2@${domain}' where id = '${similar.userId}'`);
    for (const m of [plain, plus, similar]) m.confirm();
    const leftOut = () => sql(`select kind || ' ' || id from wonderapps_dashboard.left_out where id in (${[plain, plus, similar].flatMap((m) => [`'${m.userId}'`, `'${m.creatorId}'`]).join(", ")})`).split("\n").filter(Boolean).sort();
    expect(total(c)).toBe("3");
    expect(leftOut()).toEqual([]);
    sql(`insert into wonderapps_dashboard.own_addresses (pattern) values ('maker@${domain}'), ('maker+%@${domain}')`);
    try {
      expect(total(c)).toBe("1");
      expect(leftOut()).toEqual([plain, plus].flatMap((m) => [`creator ${m.creatorId}`, `sign-in ${m.userId}`]).sort());
      expect(sql("select count(*) from wonderapps_dashboard.left_out where id is null")).toBe("0");
    } finally {
      sql(`delete from wonderapps_dashboard.own_addresses where pattern like '%@${domain}'`);
    }
    expect(() => sql("insert into wonderapps_dashboard.own_addresses (pattern) values ('Maker@wonder-members.dev')")).toThrow(/own_addresses_pattern_check/);
  });

  it("is all the portal's role can read, and the public API can't reach it", async () => {
    expect(() => asPortal("select * from public.member_sources")).toThrow(/permission denied for table member_sources/);
    expect(() => asPortal("select * from wonderapps_dashboard.excluded_accounts")).toThrow(/permission denied for table excluded_accounts/);
    expect(() => asPortal("select * from wonderapps_dashboard.own_addresses")).toThrow(/permission denied for table own_addresses/);
    expect(() => asPortal("select * from auth.users")).toThrow(/permission denied for schema auth|permission denied for table users/);
    for (const role of ["anon", "authenticated", "service_role"]) expect(() => sql(`set role ${role}; select * from wonderapps_dashboard.new_members_by_source`)).toThrow(/permission denied for schema wonderapps_dashboard/);
    for (const role of ["anon", "authenticated", "service_role"]) expect(() => sql(`set role ${role}; select * from wonderapps_dashboard.left_out`)).toThrow(/permission denied for schema wonderapps_dashboard/);
    expect((await loose(admin).schema("wonderapps_dashboard").from("new_members_by_source").select("*")).error).not.toBeNull();
  });
});

describe("the portal's list of members", () => {
  const COLUMNS = ["id", "name", "email", "joined_at", "last_seen_at", "sign_in_method", "source", "plan", "status", "details"];
  type Row = { id: string; name: string | null; email: string; source: string | null; plan: string | null; status: string; sign_in_method: string | null; last_seen_at: string | null; details: Record<string, unknown> };
  const asPortal = (q: string) => sql(`set role wonderapps_dashboard; ${q}`).split("\n").slice(1).join("\n");
  const row = (userId: string) => {
    const out = asPortal(`select to_jsonb(l) from wonderapps_dashboard.users_list l where id = '${userId}'`);
    return out ? (JSON.parse(out) as Row) : null;
  };
  /** A member with an ordinary address; `.test` ones are left out on purpose. */
  async function listed(label: string) {
    const c = await createTestCreator(label);
    const email = `${randomUUID()}@wonder-members.dev`;
    sql(`update auth.users set email = '${email}' where id = '${c.userId}'`);
    return { ...c, email };
  }
  const answer = (creatorId: string, purpose: string, granted: boolean, version = NOTICE_VERSION) =>
    sql(`insert into public.consent_records (creator_id, purpose, notice_version, granted, method) values ('${creatorId}', '${purpose}', '${version}', ${granted}, 'settings')`);

  it("has the ten agreed columns and one row per account", async () => {
    const m = await listed("listOne");
    expect(sql("select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'wonderapps_dashboard' and table_name = 'users_list'").split(",")).toEqual(COLUMNS);
    expect(asPortal("select count(*) = count(distinct id) from wonderapps_dashboard.users_list")).toBe("t");
    answer(m.creatorId, "privacy_notice", true);
    const r = row(m.userId)!;
    expect(r).toMatchObject({ id: m.userId, email: m.email, plan: null, sign_in_method: "Email" });
    expect(r.details).toMatchObject({ Role: "Member", "Email confirmed": true, "Joined by pilot invite": false });
    for (const v of Object.values(r.details)) expect(["string", "number", "boolean"]).toContain(typeof v);
  });

  it("keeps who someone is blank until they agree to a notice that says our team sees it", async () => {
    const m = await listed("listNotice");
    sql(`update public.creators set handle = 'l${randomUUID().slice(0, 8)}' where id = '${m.creatorId}'; insert into public.creator_languages (creator_id, value, position) values ('${m.creatorId}', 'Hindi', 0)`);
    const blank = () => {
      const r = row(m.userId)!;
      expect(r).toMatchObject({ id: m.userId, name: null, email: null });
      for (const k of ["Handle", "Languages", "Creative fields"]) expect(r.details).not.toHaveProperty(k);
    };
    blank();
    answer(m.creatorId, "privacy_notice", true, "2026-12-28");
    blank();
    answer(m.creatorId, "privacy_notice", true);
    expect(row(m.userId)).toMatchObject({ name: "listNotice", email: m.email, details: { Languages: "Hindi" } });
    answer(m.creatorId, "privacy_notice", false);
    blank();
  });

  it("follows the account's state", async () => {
    const m = await listed("listState");
    sql(`update public.creators set onboarding_step = 'complete' where id = '${m.creatorId}'`);
    expect(row(m.userId)!.status).toBe("Active");
    sql(`update public.creators set onboarding_step = 'about' where id = '${m.creatorId}'`);
    expect(row(m.userId)!.status).toBe("Setting up");
    sql(`update auth.users set email_confirmed_at = null where id = '${m.userId}'`);
    expect(row(m.userId)!.status).toBe("Email not confirmed");
    sql(`update auth.users set banned_until = now() + interval '1 day' where id = '${m.userId}'`);
    expect(row(m.userId)!.status).toBe("Blocked");
    sql(`update auth.users set deleted_at = now() where id = '${m.userId}'`);
    expect(row(m.userId)).toBeNull();
    sql(`update auth.users set deleted_at = null where id = '${m.userId}'`);
  });

  it("counts what someone made only while their latest answer allows usage measures", async () => {
    const m = await listed("listCounts");
    const counts = ["Creations", "Materials", "Published works", "Creative Rooms started", "Huddles started", "CreativeMind chats"];
    for (const k of counts) expect(row(m.userId)!.details).not.toHaveProperty(k);
    answer(m.creatorId, "product_analytics", true);
    for (const k of counts) expect(row(m.userId)!.details).toHaveProperty(k, 0);
    answer(m.creatorId, "product_analytics", false);
    for (const k of counts) expect(row(m.userId)!.details).not.toHaveProperty(k);
  });

  it("doesn't say where a named person came from: the Privacy notice allows that for totals only", async () => {
    const m = await listed("listSource");
    await m.client.rpc("record_member_source", args(YT));
    expect(await saved(m.creatorId)).toEqual(YT);
    expect(row(m.userId)!.source).toBeNull();
  });

  it("leaves out test addresses and accounts on the list, by either id", async () => {
    const [a, b, c] = [await createTestCreator("listTest"), await listed("listOut"), await listed("listOut2")];
    expect(row(a.userId)).toBeNull();
    expect(row(b.userId)).not.toBeNull();
    sql(`insert into wonderapps_dashboard.excluded_accounts (account_id, note) values ('${b.creatorId}', 'test'), ('${c.userId}', 'test')`);
    try {
      expect([row(b.userId), row(c.userId)]).toEqual([null, null]);
    } finally {
      sql(`delete from wonderapps_dashboard.excluded_accounts where account_id in ('${b.creatorId}', '${c.userId}')`);
    }
  });

  it("is readable by the portal alone, belongs to postgres, and opens nothing behind it", async () => {
    expect(sql("select pg_get_userbyid(relowner) from pg_class where oid = 'wonderapps_dashboard.users_list'::regclass")).toBe("postgres");
    for (const role of ["anon", "authenticated", "service_role"]) {
      expect(() => sql(`set role ${role}; select * from wonderapps_dashboard.users_list`)).toThrow(/permission denied/);
      expect(sql(`select has_table_privilege('${role}', 'wonderapps_dashboard.users_list', 'select')`)).toBe("f");
    }
    for (const right of ["insert", "update", "delete"]) expect(sql(`select has_table_privilege('wonderapps_dashboard', 'wonderapps_dashboard.users_list', '${right}')`)).toBe("f");
    for (const t of ["creators", "consent_records", "pilot_users", "creator_visits"]) expect(() => asPortal(`select * from public.${t}`)).toThrow(/permission denied/);
    expect((await loose(admin).schema("wonderapps_dashboard").from("users_list").select("*")).error).not.toBeNull();
  });
});
