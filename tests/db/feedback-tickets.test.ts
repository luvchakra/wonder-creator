import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db as AppDb } from "@wonder/db";
import { catchUpTickets, ticketFor } from "../../apps/web/src/lib/feedback/tickets";
import { adminClient, cleanupTestCreators, createTestCreator, expectDenied, expectOk, loose, type TestCreator } from "./helpers";

// Feedback / complaints as customer tickets in the WonderApps portal (docs/feedback.md › Customer tickets), against the real
// table and a stand-in portal.
const admin = adminClient();
const service = admin as unknown as AppDb;
const PORTAL = "https://wonderapps.biz/api/customer-tickets";
const FROM = new Date(Date.now() - 30 * 86_400_000).toISOString();
const ENV = { PORTAL_EMAIL_KEY: "test-key", WONDERCREATOR_CUSTOMER_TICKETS_FROM: FROM, WONDERCREATOR_APP_ORIGIN: "https://app.example" };
const DAY = 86_400_000;

let maya: TestCreator;
let calls: Array<Record<string, unknown>>;
let answer: (body: Record<string, unknown>) => Response | Promise<Response>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const taken = () => json({ ok: true, ticket: "CREATOR-95", created: true });

const add = async (over: Record<string, unknown> = {}, who = maya) =>
  (expectOk(await admin.from("app_feedback").insert({ creator_id: who.creatorId, client_id: randomUUID(), kind: "complaint", message: "Nobody answered me.", ...over } as never).select("id").single()) as { id: string }).id;
const row = async (id: string) => expectOk(await admin.from("app_feedback").select("*").eq("id", id).single());
const forgets = async () => (expectOk(await admin.from("feedback_ticket_forgets").select("ref")) as Array<{ ref: string }>).map((r) => r.ref);
const sentFor = (id: string) => calls.filter((c) => c.ref === id);

beforeAll(async () => {
  maya = await createTestCreator("ticketmaya");
});
beforeEach(async () => {
  // This file's messages only: nothing left waiting by another test takes a place in a run.
  await admin.from("app_feedback").delete().not("id", "is", null);
  await admin.from("feedback_ticket_forgets").delete().not("ref", "is", null);
  calls = [];
  answer = taken;
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url) !== PORTAL) return real(url, init);
    expect(new Headers(init!.headers).get("authorization")).toBe("Bearer test-key");
    const body = JSON.parse(init!.body as string) as Record<string, unknown>;
    calls.push(body);
    return answer(body);
  });
});
afterEach(() => vi.unstubAllGlobals());
afterAll(cleanupTestCreators);

describe("handing over", () => {
  it("sends only what the portal asks for, and keeps the ticket's number", async () => {
    const id = await add({ page: "/books" });
    await ticketFor(service, id, ENV);
    expect(calls).toEqual([{ ref: id, kind: "complaint", text: "Nobody answered me.", at: new Date((await row(id)).created_at).toISOString(), link: `https://app.example/admin/feedback?id=${id}` }]);
    expect(await row(id)).toMatchObject({ ticket: "CREATOR-95", ticket_stopped_at: null, status: "received" });
    // Once it has one, the daily run leaves it alone.
    expect(await catchUpTickets(service, ENV)).toEqual({ forgotten: 0, handedOver: 0 });
    expect(calls).toHaveLength(1);
  });

  it("gives every kind one the portal knows", async () => {
    const want = { feature: "feedback", how_it_works: "feedback", idea: "idea", issue: "problem", complaint: "complaint", comment: "feedback" };
    for (const [kind, sent] of Object.entries(want)) {
      const id = await add({ kind });
      await ticketFor(service, id, ENV);
      expect(sentFor(id)[0]!.kind).toBe(sent);
    }
  });

  it("the portal down: nothing is lost, and the next run sends it under the same ref", async () => {
    const id = await add();
    for (const down of [() => json({}, 404), () => json({}, 503), () => json({}, 429), () => json({}, 401), () => Promise.reject(new TypeError("down")), () => new Response("<html>"), () => json({ ok: true, ticket: "<b>" })]) {
      answer = down;
      await ticketFor(service, id, ENV);
      expect(await row(id)).toMatchObject({ ticket: null, ticket_stopped_at: null });
    }
    answer = taken;
    expect(await catchUpTickets(service, ENV)).toEqual({ forgotten: 0, handedOver: 1 });
    expect(new Set(calls.map((c) => c.ref))).toEqual(new Set([id]));
    expect((await row(id)).ticket).toBe("CREATOR-95");
  });

  it("stops asking at the first sign the portal is away", async () => {
    await add();
    await add();
    answer = () => json({}, 503);
    await catchUpTickets(service, ENV);
    expect(calls).toHaveLength(1);
  });

  it("a refused message isn't sent again and doesn't hold up the next", async () => {
    const bad = await add({ message: "refuse me", created_at: new Date(Date.now() - 60_000).toISOString() });
    const good = await add();
    answer = (b) => (b.text === "refuse me" ? json({}, 400) : taken());
    await catchUpTickets(service, ENV);
    await catchUpTickets(service, ENV);
    expect(sentFor(bad)).toHaveLength(1);
    expect((await row(bad)).ticket_stopped_at).not.toBeNull();
    expect((await row(good)).ticket).toBe("CREATOR-95");
  });

  it("gives up after a week, not before", async () => {
    const old = await add({ created_at: new Date(Date.now() - 8 * DAY).toISOString() });
    const recent = await add({ created_at: new Date(Date.now() - 6 * DAY).toISOString() });
    answer = () => json({}, 503);
    await catchUpTickets(service, ENV);
    expect((await row(old)).ticket_stopped_at).not.toBeNull();
    expect((await row(recent)).ticket_stopped_at).toBeNull();
  });

  it("sends nothing while it's off, on a test site, without the key, or from before it was switched on", async () => {
    const id = await add({ created_at: new Date(Date.now() - DAY).toISOString() });
    const off = [{}, { ...ENV, WONDERCREATOR_CUSTOMER_TICKETS_FROM: "" }, { ...ENV, WONDERCREATOR_CUSTOMER_TICKETS_FROM: "on" }, { ...ENV, PORTAL_EMAIL_KEY: " " }, { ...ENV, WONDERCREATOR_TEST_SITE: "on" }, { ...ENV, WONDERCREATOR_CUSTOMER_TICKETS_FROM: new Date().toISOString() }];
    for (const env of off) {
      await ticketFor(service, id, env);
      await catchUpTickets(service, env);
    }
    // With the key but no moment to start from, the daily run only asks whether the portal knows us.
    expect(calls.filter((c) => !c.ping)).toEqual([]);
    expect((await row(id)).ticket_tried_at).toBeNull();
  });
});

it("while off, the daily check says only that it's there, and never without the key or on a test site", async () => {
  await add();
  const off = { ...ENV, WONDERCREATOR_CUSTOMER_TICKETS_FROM: undefined };
  answer = () => json({ ok: true, app: "creator" });
  await catchUpTickets(service, { ...off, PORTAL_EMAIL_KEY: undefined });
  await catchUpTickets(service, { ...off, WONDERCREATOR_TEST_SITE: "on" });
  expect(calls).toEqual([]);
  await catchUpTickets(service, off);
  expect(calls).toEqual([{ ping: true }]);
});

describe("deleting", () => {
  it("an account's messages are forgotten by the portal, and tried again until they are", async () => {
    const leaving = await createTestCreator("ticketleaving");
    const sent = await add({}, leaving);
    await add({}, leaving); // never handed over: nothing to forget
    await ticketFor(service, sent, ENV);
    expect((await admin.auth.admin.deleteUser(leaving.userId)).error).toBeNull();
    expect(await forgets()).toEqual([sent]);
    answer = () => json({}, 503);
    await catchUpTickets(service, ENV);
    expect(await forgets()).toEqual([sent]);
    answer = () => json({ ok: true, found: false });
    expect(await catchUpTickets(service, ENV)).toEqual({ forgotten: 1, handedOver: 0 });
    expect(calls.at(-1)).toEqual({ forget: sent });
    expect(await forgets()).toEqual([]);
  });

  it("also when the portal never answered, because it may have it", async () => {
    const id = await add();
    answer = () => Promise.reject(new TypeError("timeout"));
    await ticketFor(service, id, ENV);
    await admin.from("app_feedback").delete().eq("id", id);
    expect(await forgets()).toEqual([id]);
  });
});

it("a creator can't write a ticket, or see or touch what is to be forgotten", async () => {
  for (const over of [{ ticket: "CREATOR-1" }, { ticket_tried_at: new Date().toISOString() }, { ticket_stopped_at: new Date().toISOString() }])
    expectDenied(await loose(maya.client).from("app_feedback").insert({ creator_id: maya.creatorId, client_id: randomUUID(), kind: "idea", message: "Mine to say", ...over }), "42501");
  expectDenied(await loose(maya.client).from("feedback_ticket_forgets").select("ref"), "42501");
  expectDenied(await loose(maya.client).from("feedback_ticket_forgets").insert({ ref: randomUUID() }), "42501");
});
