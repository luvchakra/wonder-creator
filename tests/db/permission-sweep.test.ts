import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, cleanupTestCreators, createArtifact, createMaterial, createTestCreator, createVersion, expectOk, loose, SECRET_KEY, SUPABASE_URL, type LooseDb, type TestCreator } from "./helpers";

/**
 * Every table and every function the API exposes, found by asking the database rather than from a list, so a table or
 * function added tomorrow is held to the same rules on the day it arrives. The lists below are the exceptions, each there
 * on purpose.
 */
const admin = loose(adminClient());
const anon = loose(anonClient());

/** What signed-out visitors may call: public pages, share links and counting a view. */
const PUBLIC_FUNCTIONS = ["open_share_link", "public_creator_page", "public_creator_page_testimonials", "public_dejavu", "public_work", "record_publication_event"];

/** Only the server's own key may call these: they carry secrets, move money or work across creators. */
const SERVER_FUNCTIONS = [
  "account_allow_password_change", "account_files", "account_hand_over_spaces", "app_error_record", "app_error_resolve", "app_feedback_set_status", "byok_remove", "byok_secret", "byok_store", "byok_update", "careers_key_clear", "careers_key_secret", "careers_key_store", "carousel_seed",
  "email_notice_claim", "huddle_cleanup_stale", "image_generation_cache_hit", "payment_apply_event", "payment_order_attach", "payment_refund_attach", "pilot_invite_counts", "pilot_invite_use",
  "platform_connection_clear", "platform_connection_store", "platform_connection_values", "published_files_released", "rate_limit_hit", "run_reconciliation", "run_retention", "sign_in_admins_set",
  "source_secret_read", "source_secret_store", "stale_search_subjects", "step_up_code_drop", "step_up_code_store", "step_up_code_use",
];

/** Tables no browser session may read at all, not even about itself. */
const SERVER_TABLES = ["app_errors", "careers_connection", "contact_messages", "email_notices", "feature_flags", "payment_events", "platform_branding", "pilot_invites", "pilot_users", "platform_connections", "rate_limit_counters", "reconciliation_exceptions", "reconciliation_runs", "source_connection_secrets", "step_up_codes", "waitlist"];

interface Column { type?: string; format?: string; enum?: string[] }
interface Spec {
  paths: Record<string, { post?: { parameters?: Array<{ in: string; schema?: { properties?: Record<string, Column> } }> } }>;
  definitions: Record<string, { properties: Record<string, Column> }>;
}
let spec: Spec;
let tables: string[];
let functions: string[];
let victim: TestCreator;
let stranger: TestCreator;

const PLACEHOLDER: Record<string, unknown> = { uuid: "00000000-0000-4000-8000-000000000000", boolean: true, date: "2026-01-01", jsonb: {}, json: {} };
/** A well-formed value for a parameter, so a call is refused for who asks and not for what was sent. */
function placeholder(c: Column): unknown {
  if (c.enum?.length) return c.enum[0];
  if (c.type === "array") return [];
  if (c.type === "integer" || c.type === "number") return 1;
  if (c.type === "boolean") return true;
  if (c.format?.startsWith("timestamp")) return "2026-01-01T00:00:00Z";
  return PLACEHOLDER[c.format ?? ""] ?? "x";
}
function argsOf(fn: string): Record<string, unknown> {
  const props = spec.paths[`/rpc/${fn}`]?.post?.parameters?.find((p) => p.in === "body")?.schema?.properties ?? {};
  return Object.fromEntries(Object.entries(props).map(([k, c]) => [k, placeholder(c)]));
}

/** Runs `check` on every name, a few at a time, and returns the names it objects to. */
async function offenders(names: string[], check: (name: string) => Promise<string | null>): Promise<string[]> {
  const queue = [...names];
  const bad: string[] = [];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let n = queue.shift(); n; n = queue.shift()) {
        const why = await check(n);
        if (why) bad.push(`${n}: ${why}`);
      }
    }),
  );
  return bad.sort();
}

beforeAll(async () => {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/`, { headers: { apikey: SECRET_KEY } });
  spec = (await res.json()) as Spec;
  tables = Object.keys(spec.definitions).sort();
  functions = Object.keys(spec.paths).filter((p) => p.startsWith("/rpc/")).map((p) => p.slice(5)).sort();

  [victim, stranger] = await Promise.all([createTestCreator("sweepVictim"), createTestCreator("sweepStranger")]);
  // Something private in the places people keep the most.
  const me = victim.creatorId;
  const db = loose(victim.client);
  const [material, artifact] = await Promise.all([createMaterial(victim, "Private note"), createArtifact(victim, { title: "Private poem" })]);
  await createVersion(victim, artifact, "private words");
  const conversation = expectOk(await db.from("conversations").insert({ creator_id: me, title: "private" }).select("id").single()) as { id: string };
  for (const [table, row] of [
    ["conversation_messages", { conversation_id: conversation.id, role: "creator", content: "private" }],
    ["creative_memories", { category: "creative_fact", statement: "private", source_kind: "creator" }],
    ["projects", { title: "Private room" }],
    ["dejavus", { name: `Private ${randomUUID()}` }],
    ["reference_shelves", { name: "Private shelf" }],
    ["material_collections", { name: "Private collection" }],
    ["creative_material_tags", { material_id: material, tag: "private" }],
    ["app_feedback", { client_id: randomUUID(), kind: "idea", message: "Private feedback" }],
    ["video_books", { kind: "teaser", title: "Private teaser", duration_s: 30, aspect: "16:9" }],
  ] as const) expectOk(await db.from(table).insert({ creator_id: me, ...row }));
  expectOk(await admin.from("jobs").insert({ creator_id: me, kind: "test.job", payload: { secret: true } }));
});
afterAll(cleanupTestCreators);

describe("the sweep sees the database", () => {
  it("finds the tables and functions, and every name on the lists above still exists", () => {
    expect(tables.length).toBeGreaterThan(150);
    expect(functions.length).toBeGreaterThan(120);
    expect([...PUBLIC_FUNCTIONS, ...SERVER_FUNCTIONS].filter((f) => !functions.includes(f))).toEqual([]);
    expect(SERVER_TABLES.filter((t) => !tables.includes(t))).toEqual([]);
  });
});

describe("signed out", () => {
  it("reads no row of any table", async () => {
    expect(await offenders(tables, async (t) => ((await anon.from(t).select("*").limit(1)).data?.length ? "readable" : null))).toEqual([]);
  });

  it("writes to no table", async () => {
    expect(await offenders(tables, async (t) => ((await anon.from(t).insert({})).error ? null : "insertable"))).toEqual([]);
  });

  it("calls no function but the public ones", async () => {
    const open = await offenders(functions, async (f) => {
      const { error } = await anon.rpc(f, argsOf(f));
      return error?.code === "42501" && error.message.startsWith("permission denied for function") ? null : `answered ${error?.code ?? "ok"}`;
    });
    expect(open.map((o) => o.split(":")[0])).toEqual(PUBLIC_FUNCTIONS);
  });
});

describe("signed in as someone else", () => {
  const rows = (db: LooseDb, table: string) => db.from(table).select("*").eq("creator_id", victim.creatorId).limit(50);
  const owned = () => tables.filter((t) => "creator_id" in spec.definitions[t]!.properties);

  it("no table shows another creator's private rows", async () => {
    let held = 0;
    const leaks = await offenders(owned(), async (t) => {
      const truth = (await rows(admin, t)).data?.length ?? 0;
      held += truth ? 1 : 0;
      return (await rows(loose(stranger.client), t)).data?.length ? `shows ${truth}` : null;
    });
    expect(leaks).toEqual([]);
    expect(held).toBeGreaterThan(12); // the victim really had rows to leak
  });

  it("no table lets them be changed or deleted, and every row is still there after trying", async () => {
    const before = new Map<string, string>();
    for (const t of owned()) before.set(t, JSON.stringify((await rows(admin, t)).data));
    const db = loose(stranger.client);
    const hit = await offenders(owned(), async (t) => {
      const taken = await db.from(t).update({ creator_id: stranger.creatorId }).eq("creator_id", victim.creatorId).select("creator_id");
      const gone = await db.from(t).delete().eq("creator_id", victim.creatorId).select("creator_id");
      return taken.data?.length ? "taken over" : gone.data?.length ? "deleted" : null;
    });
    expect(hit).toEqual([]);
    for (const t of owned()) expect(JSON.stringify((await rows(admin, t)).data), t).toBe(before.get(t));
  });

  it("no table takes a row written in another creator's name", async () => {
    const db = loose(stranger.client);
    // Real columns with well-formed values, so a missing column isn't what stops it.
    const forged = await offenders(owned(), async (t) => {
      const props = spec.definitions[t]!.properties;
      const row = Object.fromEntries(Object.entries(props).map(([k, c]) => [k, k === "id" ? randomUUID() : k === "creator_id" ? victim.creatorId : placeholder(c)]));
      return (await db.from(t).insert(row)).error ? null : "accepted";
    });
    expect(forged).toEqual([]);
  });

  it("server-only tables and functions are out of reach, even with the right arguments", async () => {
    const db = loose(stranger.client);
    expect(await offenders(SERVER_TABLES, async (t) => ((await db.from(t).select("*").limit(1)).data?.length ? "readable" : null))).toEqual([]);
    expect(await offenders(SERVER_FUNCTIONS, async (f) => ((await db.rpc(f, argsOf(f))).error?.code === "42501" ? null : "callable"))).toEqual([]);
  });

  it("no function fails in a way it didn't expect when given well-formed nonsense", async () => {
    // Raised on purpose, or refused by a constraint. Anything else (a missing column, a null dereference) is a bug in it.
    const expected = /^(42501|P0002|P0001|22023|23\d{3}|22P02|PGRST\d+)$/;
    const callable = functions.filter((f) => !SERVER_FUNCTIONS.includes(f));
    expect(await offenders(callable, async (f) => {
      const { error } = await loose(stranger.client).rpc(f, argsOf(f));
      return !error || expected.test(error.code) ? null : `${error.code} ${error.message}`;
    })).toEqual([]);
  });
});
