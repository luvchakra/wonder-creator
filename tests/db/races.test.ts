import { randomUUID } from "node:crypto";
import { addLicense, createArtifact as createCreation } from "@wonder/creator-studio";
import type { Db as AppDb } from "@wonder/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, cleanupTestCreators, createArtifact, createTestCreators, createVersion, expectDenied, expectOk, type TestCreator } from "./helpers";

// Things that go wrong only when two requests arrive together, or in the order nobody planned for.
const admin = adminClient();
let owner: TestCreator;
let others: TestCreator[];
let piece: string;

const apply = (o: string, args: { kind: string; refund?: string; amount?: number; eventId?: string }) =>
  admin.rpc("payment_apply_event", {
    p_provider: "razorpay",
    p_event_id: args.eventId ?? `evt_${randomUUID()}`,
    p_event_type: `test.${args.kind}`,
    p_body_sha256: "0".repeat(64),
    p_kind: args.kind,
    p_ref: `plink_${o}`,
    p_payment: `pay_${o}`,
    p_refund_ref: args.refund,
    p_amount: args.amount,
    p_currency: "INR",
  });

/** An order of ₹1,000 waiting for its payment. */
async function openOrder(): Promise<string> {
  const lic = await addLicense(owner.client as unknown as AppDb, owner.creatorId, piece, { licenseType: "commercial", mode: "paid_nonexclusive", feeAmount: 1000, feeCurrency: "INR", status: "active" });
  const o = expectOk(await owner.client.rpc("payment_order_open", { p_license: lic.id }));
  expectOk(await admin.rpc("payment_order_attach", { p_order: o.id, p_provider: "razorpay", p_ref: `plink_${o.id}`, p_url: "https://rzp.io/i/x", p_expires_at: new Date(Date.now() + 3_600_000).toISOString() }));
  return o.id;
}
async function paidOrder(): Promise<string> {
  const id = await openOrder();
  expect(expectOk(await apply(id, { kind: "paid", amount: 100_000 }))).toBe("applied");
  return id;
}
const refund = (order: string, amount: number, reason = "Partial use only") => owner.client.rpc("payment_refund_request", { p_order: order, p_amount_minor: amount, p_reason: reason });
const order = async (id: string) => expectOk(await admin.from("payment_orders").select("status, refunded_minor").eq("id", id).single());
async function balance(id: string) {
  const lines = expectOk(await admin.from("ledger_entries").select("debit_minor, credit_minor").eq("order_id", id));
  const sum = (k: "debit_minor" | "credit_minor") => lines.reduce((a, l) => a + Number(l[k]), 0);
  expect(sum("debit_minor")).toBe(sum("credit_minor"));
  return lines.length / 2;
}

beforeAll(async () => {
  [owner, ...others] = (await createTestCreators(5, "race")) as [TestCreator, ...TestCreator[]];
  piece = (await createCreation(owner.client as unknown as AppDb, owner.creatorId, { artifactType: "poem", title: "Monsoon", content: "Rain.", authorKind: "creator", provenance: { origin: "typed" } })).id;
});
afterAll(cleanupTestCreators);

describe("payments", () => {
  it("the same payment told to us ten times at once, half under one event id, is booked once", async () => {
    const id = await openOrder();
    const same = `evt_${randomUUID()}`;
    const all = await Promise.all(Array.from({ length: 10 }, (_, i) => apply(id, { kind: "paid", amount: 100_000, eventId: i % 2 ? same : undefined })));
    expect(all.filter((r) => r.data === "applied")).toHaveLength(1);
    expect((await order(id)).status).toBe("paid");
    expect(await balance(id)).toBe(1);
  });

  it("paid and expired arriving together: the money wins", async () => {
    const id = await openOrder();
    await Promise.all([apply(id, { kind: "expired" }), apply(id, { kind: "paid", amount: 100_000 }), apply(id, { kind: "failed" })]);
    expect((await order(id)).status).toBe("paid");
  });

  it("the money wins whichever report came first", async () => {
    for (const kind of ["expired", "failed"]) {
      const id = await openOrder();
      expect(expectOk(await apply(id, { kind }))).toBe("applied");
      expect(expectOk(await apply(id, { kind: "paid", amount: 100_000 })), kind).toBe("applied");
      expect((await order(id)).status).toBe("paid");
      expect(await balance(id)).toBe(1);
      // And a late failure can't take it back.
      expect(expectOk(await apply(id, { kind: "failed" }))).toBe("duplicate_state");
      expect((await order(id)).status).toBe("paid");
    }
  });

  it("eight refunds asked for at once never promise more than was paid", async () => {
    const id = await paidOrder();
    const all = await Promise.all(Array.from({ length: 8 }, () => refund(id, 30_000)));
    expect(all.filter((r) => !r.error)).toHaveLength(3);
    for (const r of all) if (r.error) expect(r.error.message).toMatch(/exceeds/);
  });

  it("a refund confirmed before our own request came back is one refund, with the payee's reason, and holds nothing", async () => {
    const id = await paidOrder();
    const asked = expectOk(await refund(id, 40_000, "Only half was used"));
    const ref = `rfnd_${randomUUID()}`;
    expect(expectOk(await apply(id, { kind: "refund_succeeded", refund: ref, amount: 40_000 }))).toBe("applied");
    const attached = expectOk(await admin.rpc("payment_refund_attach", { p_refund: asked.id, p_ref: ref }));
    expect(attached).toMatchObject({ status: "succeeded", reason: "Only half was used", requested_by: asked.requested_by, provider_refund_ref: ref });
    expect(expectOk(await admin.from("payment_refunds").select("id").eq("order_id", id))).toEqual([{ id: attached.id }]);
    expect(await order(id)).toEqual({ status: "partially_refunded", refunded_minor: 40_000 });
    // Everything that is left can still be given back, and not a paisa more.
    expectDenied(await refund(id, 60_001));
    expectOk(await refund(id, 60_000));
    // The provider repeating itself changes nothing.
    expect(expectOk(await apply(id, { kind: "refund_succeeded", refund: ref, amount: 40_000 }))).toBe("duplicate_state");
    expect(await balance(id)).toBe(2);
  });

  it("the confirmation and our request landing at the same moment, five times over, still make one refund each", async () => {
    for (let i = 0; i < 5; i++) {
      const id = await paidOrder();
      const asked = expectOk(await refund(id, 100_000));
      const ref = `rfnd_${randomUUID()}`;
      const [told, attached] = await Promise.all([apply(id, { kind: "refund_succeeded", refund: ref, amount: 100_000 }), admin.rpc("payment_refund_attach", { p_refund: asked.id, p_ref: ref })]);
      expect(told.error).toBeNull();
      expect(attached.error).toBeNull();
      expect(expectOk(await admin.from("payment_refunds").select("status").eq("order_id", id))).toEqual([{ status: "succeeded" }]);
      expect(await order(id)).toEqual({ status: "refunded", refunded_minor: 100_000 });
    }
  });

  it("another order's refund reference can't be attached to this one, and a settled refund can't be attached again", async () => {
    const [a, b] = [await paidOrder(), await paidOrder()];
    const ref = `rfnd_${randomUUID()}`;
    expect(expectOk(await apply(a, { kind: "refund_succeeded", refund: ref, amount: 10_000 }))).toBe("applied");
    const asked = expectOk(await refund(b, 10_000));
    expectDenied(await admin.rpc("payment_refund_attach", { p_refund: asked.id, p_ref: ref }), "23505");
    expect(await order(b)).toEqual({ status: "paid", refunded_minor: 0 });
    const done = expectOk(await admin.rpc("payment_refund_attach", { p_refund: asked.id, p_ref: `rfnd_${randomUUID()}` }));
    expectDenied(await admin.rpc("payment_refund_attach", { p_refund: done.id, p_ref: `rfnd_${randomUUID()}` }), "22023");
  });
});

describe("conversations", () => {
  const start = async () =>
    expectOk(await owner.client.from("open_conversations").insert({ creator_id: owner.creatorId, title: "Which light?", intent: "discuss", visibility: "public" }).select("id").single()).id;
  const reply = (c: TestCreator, conversation: string) =>
    c.client.from("open_conversation_replies").insert({ conversation_id: conversation, creator_id: c.creatorId, body: "Morning light." }).select("id").single();
  const counts = async (id: string) => expectOk(await admin.from("open_conversations").select("reply_count, participant_count").eq("id", id).single());

  it("every reply sent at the same moment is counted, and so is every one taken away", async () => {
    const id = await start();
    const sent = await Promise.all(others.flatMap((c) => [reply(c, id), reply(c, id), reply(c, id)]));
    const ids = sent.map((r) => expectOk(r).id);
    expect(await counts(id)).toEqual({ reply_count: 12, participant_count: 5 });
    const removed = await Promise.all(ids.slice(0, 7).map((r) => owner.client.rpc("open_conversation_remove_reply", { p_reply: r })));
    for (const r of removed) expect(r.error).toBeNull();
    expect((await counts(id)).reply_count).toBe(5);
  });

  it("only the owner removes a reply: not a visitor who isn't signed in, a stranger, or its own neighbour", async () => {
    const id = await start();
    const r = expectOk(await reply(others[0]!, id)).id;
    expectDenied(await anonClient().rpc("open_conversation_remove_reply", { p_reply: r }), "42501");
    expectDenied(await others[1]!.client.rpc("open_conversation_remove_reply", { p_reply: r }), "42501");
    expect((await counts(id)).reply_count).toBe(1);
    expect((await owner.client.rpc("open_conversation_remove_reply", { p_reply: r })).error).toBeNull();
    expect((await counts(id)).reply_count).toBe(0);
  });
});

describe("versions", () => {
  it("twelve saves at once become twelve versions, numbered without a gap or a repeat", async () => {
    const id = await createArtifact(owner);
    await Promise.all(Array.from({ length: 12 }, (_, i) => createVersion(owner, id, `draft ${i}`)));
    const rows = expectOk(await admin.from("artifact_versions").select("version_number, content").eq("artifact_id", id).order("version_number"));
    expect(rows.map((r) => r.version_number)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(new Set(rows.map((r) => r.content)).size).toBe(12);
  });
});
