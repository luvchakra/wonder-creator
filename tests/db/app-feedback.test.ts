import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db as AppDb } from "@wonder/db";
import { exportPersonalData } from "@wonder/creator-identity";
import { FEEDBACK_KINDS } from "../../apps/web/src/lib/feedback/options";
import { feedbackInbox, inboxQuery, saveFeedback, setFeedbackStatus } from "../../apps/web/src/lib/feedback/service";
import { adminClient, anonClient, cleanupTestCreators, createTestCreator, expectDenied, expectNoRowsAffected, expectOk, loose, type TestCreator } from "./helpers";

// Feedback on Wonder Creator (docs/feedback.md): a creator writes and reads their own, changes nothing after sending, and
// where it stands is the server's to say.
const admin = adminClient();
const app = (c: TestCreator) => c.client as unknown as AppDb;
const service = admin as unknown as AppDb;
let maya: TestCreator;
let other: TestCreator;

const row = (c: TestCreator, over: Record<string, unknown> = {}) => ({ creator_id: c.creatorId, client_id: randomUUID(), kind: "idea", message: "Let me pin a Creation.", ...over });
const send = async (c: TestCreator, over: Record<string, unknown> = {}) =>
  expectOk(await loose(c.client).from("app_feedback").insert(row(c, over)).select("id, status, status_at, notified_at, client_id").single()) as { id: string; status: string; status_at: string | null; notified_at: string | null; client_id: string };
const truth = async (id: string) => expectOk(await admin.from("app_feedback").select("*").eq("id", id).single());

beforeAll(async () => {
  [maya, other] = (await Promise.all([createTestCreator("fbmaya"), createTestCreator("fbother")])) as [TestCreator, TestCreator];
});
afterAll(cleanupTestCreators);

describe("sending", () => {
  it("lands as received, unanswered and unmailed", async () => {
    expect(await send(maya)).toMatchObject({ status: "received", status_at: null, notified_at: null });
  });

  it("can't be sent in someone else's name, or in nobody's", async () => {
    expectDenied(await loose(other.client).from("app_feedback").insert(row(maya)), "42501");
    expectDenied(await loose(maya.client).from("app_feedback").insert({ client_id: randomUUID(), kind: "idea", message: "No name on this" }));
    // One bad row in a batch takes the whole batch with it.
    const mine = row(other);
    expectDenied(await loose(other.client).from("app_feedback").insert([mine, row(maya)]), "42501");
    expect(expectOk(await admin.from("app_feedback").select("id").eq("client_id", mine.client_id))).toEqual([]);
  });

  it("can't set what belongs to the server", async () => {
    for (const over of [{ status: "done" }, { status: "received" }, { status_at: new Date().toISOString() }, { notified_at: new Date().toISOString() }, { created_at: "2020-01-01T00:00:00Z" }, { id: randomUUID() }]) {
      expectDenied(await loose(maya.client).from("app_feedback").insert(row(maya, over)), "42501");
    }
  });

  it("refuses words, kinds and pages the form would never send, even past the API", async () => {
    const bad: Array<Record<string, unknown>> = [
      { message: "" }, { message: "abcd" }, { message: "  ab \n\n\t " }, { message: "x".repeat(4001) },
      { kind: "bug" }, { kind: "" }, { kind: "IDEA" },
      { page: "" }, { page: "books" }, { page: "//evil.example" }, { page: "/\\evil.example" }, { page: "https://evil.example" }, { page: "/explore?q=secret" }, { page: "/x#token" }, { page: "/a b" }, { page: `/${"x".repeat(200)}` },
    ];
    for (const over of bad) expectDenied(await loose(maya.client).from("app_feedback").insert(row(maya, over)), "23514");
    for (const over of [{ message: null }, { kind: null }, { client_id: null }]) expectDenied(await loose(maya.client).from("app_feedback").insert(row(maya, over)), "23502");
    expectDenied(await loose(maya.client).from("app_feedback").insert(row(maya, { client_id: "not-a-uuid" })), "22P02");
  });

  it("takes every kind the form offers", async () => {
    for (const kind of FEEDBACK_KINDS) expect((await truth((await send(maya, { kind })).id)).kind).toBe(kind);
  });

  it("takes the longest message and page allowed", async () => {
    await send(maya, { message: "x".repeat(4000), page: `/${"x".repeat(199)}` });
    await send(maya, { page: "/" });
  });

  it("lands once per id for one creator, and never collides with another's", async () => {
    const client_id = randomUUID();
    await send(maya, { client_id });
    expectDenied(await loose(maya.client).from("app_feedback").insert(row(maya, { client_id })), "23505");
    await send(other, { client_id });
  });

  it("ten retries at once save one, and all ten hear the same answer", async () => {
    const f = { clientId: randomUUID(), kind: "issue" as const, message: "It saved twice.", page: null };
    const all = await Promise.all(Array.from({ length: 10 }, () => saveFeedback(app(maya), maya.creatorId, f)));
    expect(new Set(all.map((r) => r.item.id)).size).toBe(1);
    expect(all.filter((r) => r.created)).toHaveLength(1);
    expect(expectOk(await admin.from("app_feedback").select("id").eq("client_id", f.clientId))).toHaveLength(1);
  });

  it("a reused id keeps the first words", async () => {
    const f = { clientId: randomUUID(), kind: "idea" as const, message: "The first words", page: null };
    await saveFeedback(app(maya), maya.creatorId, f);
    expect((await saveFeedback(app(maya), maya.creatorId, { ...f, kind: "issue", message: "Quite different words" })).item).toMatchObject({ kind: "idea", message: "The first words" });
  });
});

describe("who can see and change it", () => {
  it("only its writer reads it: not another creator, not a visitor", async () => {
    const { id } = await send(maya);
    expect(expectOk(await maya.client.from("app_feedback").select("id").eq("id", id))).toHaveLength(1);
    expect(expectOk(await other.client.from("app_feedback").select("id").eq("id", id))).toEqual([]);
    expect(expectOk(await other.client.from("app_feedback").select("id").eq("creator_id", maya.creatorId))).toEqual([]);
    const count = await other.client.from("app_feedback").select("id", { count: "exact", head: true }).eq("creator_id", maya.creatorId);
    expect(count.count).toBe(0);
    expectDenied(await loose(anonClient()).from("app_feedback").select("id"), "42501");
    expectDenied(await loose(anonClient()).from("app_feedback").insert(row(maya)), "42501");
  });

  it("nobody changes or removes it from the browser, its writer included", async () => {
    const { id } = await send(maya, { message: "As I sent it" });
    for (const c of [maya, other]) {
      for (const patch of [{ status: "done" }, { message: "Rewritten words" }, { creator_id: other.creatorId }]) expectNoRowsAffected(await loose(c.client).from("app_feedback").update(patch).eq("id", id).select("id"));
      expectNoRowsAffected(await loose(c.client).from("app_feedback").delete().eq("id", id).select("id"));
      expectDenied(await loose(c.client).from("app_feedback").upsert({ ...row(c), id, message: "Rewritten words" }));
    }
    expect(await truth(id)).toMatchObject({ message: "As I sent it", status: "received", creator_id: maya.creatorId });
  });

  it("nobody sets a status by calling the function themselves", async () => {
    const { id } = await send(maya);
    for (const c of [maya.client, other.client, anonClient()]) expectDenied(await loose(c).rpc("app_feedback_set_status", { p_creator: maya.creatorId, p_id: id, p_status: "done" }), "42501");
    expect((await truth(id)).status).toBe("received");
  });
});

describe("where it stands", () => {
  const audit = async (id: string) => expectOk(await admin.from("audit_logs").select("action, actor_creator_id, metadata").eq("object_id", id).eq("object_type", "app_feedback"));

  it("moves with one audit entry that says who, from and to, and never the words", async () => {
    const { id } = await send(maya, { message: "Private words here" });
    expect(await setFeedbackStatus(service, other.creatorId, id, "planned")).toBe("planned");
    expect((await truth(id)).status_at).not.toBeNull();
    expect(await audit(id)).toEqual([{ action: "admin.feedback_status", actor_creator_id: other.creatorId, metadata: { from: "received", to: "planned" } }]);
    expect(expectOk(await maya.client.from("app_feedback").select("status").eq("id", id).single())).toEqual({ status: "planned" });
  });

  it("choosing the same status again changes nothing and records nothing", async () => {
    const { id } = await send(maya);
    await setFeedbackStatus(service, other.creatorId, id, "received");
    expect((await truth(id)).status_at).toBeNull();
    expect(await audit(id)).toEqual([]);
  });

  it("an unknown status changes nothing and leaves no audit entry", async () => {
    const { id } = await send(maya);
    for (const status of ["deleted", "", "DONE"]) await expect(setFeedbackStatus(service, other.creatorId, id, status as "done")).rejects.toMatchObject({ code: "validation" });
    await expect(setFeedbackStatus(service, other.creatorId, id, null as unknown as "done")).rejects.toBeDefined();
    expect(await truth(id)).toMatchObject({ status: "received", status_at: null });
    expect(await audit(id)).toEqual([]);
  });

  it("something that isn't there is 'not found', with no audit entry", async () => {
    const id = randomUUID();
    await expect(setFeedbackStatus(service, other.creatorId, id, "done")).rejects.toMatchObject({ code: "not_found" });
    expect(await audit(id)).toEqual([]);
  });

  it("two administrators at once: both are recorded, in order, and the last one stands", async () => {
    const { id } = await send(maya);
    await Promise.all([setFeedbackStatus(service, other.creatorId, id, "planned"), setFeedbackStatus(service, maya.creatorId, id, "done")]);
    const entries = (await audit(id)).map((e) => e.metadata as { from: string; to: string });
    expect(entries).toHaveLength(2);
    const first = entries.find((e) => e.from === "received")!;
    const last = entries.find((e) => e !== first)!;
    expect(last.from).toBe(first.to);
    expect((await truth(id)).status).toBe(last.to);
  });
});

describe("the inbox", () => {
  it("pages through everything once, even when many share one moment, and filters", async () => {
    const writer = await createTestCreator("fbpager");
    const at = "2031-01-01T00:00:00.123456+00:00"; // newer than anything else here
    expectOk(await admin.from("app_feedback").insert(Array.from({ length: 7 }, (_, i) => ({ ...row(writer), message: `Same moment ${i}`, kind: i % 2 ? "issue" : "idea", created_at: at }))).select("id"));
    const seen: string[] = [];
    let before: string | null = null;
    for (let i = 0; i < 4; i++) {
      const page = await feedbackInbox(service, inboxQuery({ before: before ?? undefined }), 2);
      seen.push(...page.items.map((x) => x.message));
      before = page.next;
      expect(before).not.toBeNull();
    }
    const mine = seen.filter((m) => m.startsWith("Same moment"));
    expect(mine).toHaveLength(7);
    expect(new Set(mine).size).toBe(7);
    const issues = await feedbackInbox(service, inboxQuery({ kind: "issue", status: "received" }), 3);
    expect(issues.items.map((x) => x.kind)).toEqual(["issue", "issue", "issue"]);
    expect(issues.items[0]!.from.name).toBe("fbpager");
  });

  it("run with a creator's own client instead of the server's, it shows only theirs", async () => {
    await send(maya);
    await send(other, { message: "Someone else's words" });
    const seen = await feedbackInbox(app(maya), inboxQuery({}), 50);
    expect(seen.items.length).toBeGreaterThan(0);
    expect(seen.items.map((x) => x.message)).not.toContain("Someone else's words");
  });
});

describe("a creator's data", () => {
  it("is in their export, and only theirs", async () => {
    await send(maya, { message: "Mine to download" });
    await send(other, { message: "Not hers to download" });
    const out = JSON.stringify((await exportPersonalData(app(maya), maya.creatorId)).app_feedback);
    expect(out).toContain("Mine to download");
    expect(out).not.toContain("Not hers to download");
  });

  it("goes with the account", async () => {
    const leaving = await createTestCreator("fbleaving");
    const { id } = await send(leaving);
    expect((await admin.auth.admin.deleteUser(leaving.userId)).error).toBeNull();
    expect(expectOk(await admin.from("app_feedback").select("id").eq("id", id))).toEqual([]);
  });
});
