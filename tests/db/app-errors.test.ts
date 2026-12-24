import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, cleanupTestCreators, createTestCreator, expectOk, loose, type TestCreator } from "./helpers";

// App errors (docs/app-errors.md): counted by the server, and the team is told once, not every time.
const admin = loose(adminClient());
const made: string[] = [];
let maya: TestCreator;

const record = async (fingerprint: string, times = 1) => {
  made.push(fingerprint);
  return (expectOk(await admin.rpc("app_error_record", { p_fingerprint: fingerprint, p_event: "api.unhandled", p_route: "/api/v1/x", p_detail: "broke", p_ref: "r", p_times: times })) as Array<{ tell: boolean; seen: number }>)[0]!;
};
const row = async (fingerprint: string) => expectOk(await admin.from("app_errors").select("*").eq("fingerprint", fingerprint).single()) as Record<string, string | number | null> & { id: string };
const set = async (fingerprint: string, values: Record<string, unknown>) => void expectOk(await admin.from("app_errors").update(values).eq("fingerprint", fingerprint).select("id"));
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

beforeAll(async () => {
  maya = await createTestCreator("errmaya");
  // Alerts from an earlier run would use up this hour's ten.
  await admin.from("app_errors").update({ alerted_at: hoursAgo(2) }).gt("alerted_at", hoursAgo(1));
});
afterAll(async () => {
  await admin.from("app_errors").delete().in("fingerprint", made);
  await cleanupTestCreators();
});

describe("recording", () => {
  it("tells the team the first time, counts after that, and tells again a day later", async () => {
    const f = randomUUID();
    expect(await record(f)).toEqual({ tell: true, seen: 1 });
    expect(await record(f, 5)).toEqual({ tell: false, seen: 6 });
    await set(f, { alerted_at: hoursAgo(25) });
    expect(await record(f)).toEqual({ tell: true, seen: 7 });
  });

  it("many at once are all counted, and tell once", async () => {
    const f = randomUUID();
    const all = await Promise.all(Array.from({ length: 12 }, () => record(f)));
    expect(all.filter((r) => r.tell)).toHaveLength(1);
    expect((await row(f)).seen).toBe(12);
  });

  it("a fixed one that comes back is open again, and tells", async () => {
    const f = randomUUID();
    await record(f);
    const { id } = await row(f);
    expect(expectOk(await admin.rpc("app_error_resolve", { p_creator: maya.creatorId, p_id: id }))).toBe(true);
    expect((await row(f)).resolved_at).not.toBeNull();
    const audit = expectOk(await admin.from("audit_logs").select("actor_creator_id").eq("action", "admin.app_error_fixed").eq("object_id", id));
    expect(audit).toEqual([{ actor_creator_id: maya.creatorId }]);
    expect((await record(f)).tell).toBe(true);
    expect((await row(f)).resolved_at).toBeNull();
  });

  it("says so when there is nothing to mark fixed", async () => {
    expect(expectOk(await admin.rpc("app_error_resolve", { p_creator: maya.creatorId, p_id: randomUUID() }))).toBe(false);
  });

  it("tells at most ten times in an hour, and still counts the rest", async () => {
    const tells: boolean[] = [];
    for (let i = 0; i < 12; i++) tells.push((await record(randomUUID())).tell);
    expect(tells.at(-1)).toBe(false);
    const { count } = await admin.from("app_errors").select("id", { count: "exact", head: true }).gt("alerted_at", hoursAgo(1));
    expect(count).toBe(10);
  });
});
