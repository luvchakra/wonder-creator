import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { markThreadRead, openDirectThread, sendDirectMessage } from "@wonder/creator-projects";
import type { Db as AppDb } from "@wonder/db";
import { adminClient, anonClient, cleanupTestCreators, createTestCreator, expectDenied, expectOk, loose, type TestCreator } from "./helpers";

/** Emails about messages and invitations (docs/people-emails.md): whose switches, and when one is due. */
const admin = adminClient();
const db = (x: TestCreator) => x.client as unknown as AppDb;
let asha: TestCreator;
let ben: TestCreator;
let thread: string;

beforeAll(async () => {
  [asha, ben] = await Promise.all([createTestCreator("mailAsha"), createTestCreator("mailBen")]);
  for (const c of [asha, ben]) expectOk(await admin.from("creators").update({ collaboration_availability: "open", onboarding_step: "complete", visibility: "public" }).eq("id", c.creatorId).select("id"));
  thread = await openDirectThread(db(asha), ben.creatorId);
});
afterAll(cleanupTestCreators);
beforeEach(async () => {
  await admin.from("email_notices").delete().in("creator_id", [asha.creatorId, ben.creatorId]);
  await admin.from("email_preferences").delete().in("creator_id", [asha.creatorId, ben.creatorId]);
});

const claim = async (kind: string, subject: string, to = ben, from = asha) => expectOk(await admin.rpc("email_notice_claim", { p_to: to.creatorId, p_from: from.creatorId, p_kind: kind, p_subject: subject })) as Array<{ email: string; sender: string | null }>;
const backdate = async (subject: string, days: number) => expectOk(await admin.from("email_notices").update({ sent_at: new Date(Date.now() - days * 86_400_000).toISOString() }).eq("creator_id", ben.creatorId).eq("subject", subject).select("subject"));

describe("the switches", () => {
  it("are each creator's own", async () => {
    expectOk(await ben.client.from("email_preferences").insert({ creator_id: ben.creatorId, messages: false }).select("creator_id"));
    expect(expectOk(await asha.client.from("email_preferences").select("*"))).toEqual([]);
    expect(expectOk(await asha.client.from("email_preferences").update({ messages: true }).eq("creator_id", ben.creatorId).select("creator_id"))).toEqual([]);
    expectDenied(await asha.client.from("email_preferences").upsert({ creator_id: ben.creatorId, messages: true }), "42501");
    expectDenied(await anonClient().from("email_preferences").select("*"), "42501");
  });

  it("stop only their own kind", async () => {
    expectOk(await ben.client.from("email_preferences").insert({ creator_id: ben.creatorId, invitations: false }).select("creator_id"));
    await sendDirectMessage(db(asha), asha.creatorId, thread, { body: "Hello" });
    expect(await claim("invitations", "crew:1")).toEqual([]);
    expect(await claim("messages", thread)).toEqual([{ email: ben.email, sender: "mailAsha" }]);
  });
});

describe("when an email is due", () => {
  it("a message: only while unread, once until it is read, and again after a week", async () => {
    await sendDirectMessage(db(asha), asha.creatorId, thread, { body: "Are you free?" });
    expect(await claim("messages", thread)).toHaveLength(1);
    await sendDirectMessage(db(asha), asha.creatorId, thread, { body: "Hello?" });
    expect(await claim("messages", thread)).toEqual([]);
    await backdate(`messages:${thread}`, 8);
    expect(await claim("messages", thread)).toHaveLength(1);
    await markThreadRead(db(ben), ben.creatorId, thread);
    expect(await claim("messages", thread)).toEqual([]);
    await sendDirectMessage(db(asha), asha.creatorId, thread, { body: "One more thing" });
    expect(await claim("messages", thread)).toHaveLength(1);
    // The writer has nothing unread from the other person, and a stranger isn't in the conversation.
    expect(await claim("messages", thread, asha, ben)).toEqual([]);
    const cy = await createTestCreator("mailCy");
    expect(await claim("messages", thread, cy, asha)).toEqual([]);
  });

  it("an invitation: once a day for the same one, even when asked twice at the same moment", async () => {
    const both = await Promise.all([claim("invitations", "crew:2"), claim("invitations", "crew:2")]);
    expect(both.flat()).toHaveLength(1);
    expect(await claim("invitations", "crew:3")).toHaveLength(1);
    await backdate("invitations:crew:2", 2);
    expect(await claim("invitations", "crew:2")).toHaveLength(1);
  });

  it("never more than 20 a day", async () => {
    expectOk(await admin.from("email_notices").insert(Array.from({ length: 19 }, (_, i) => ({ creator_id: ben.creatorId, subject: `x:${i}` }))).select("subject"));
    const last = await Promise.all([claim("invitations", "crew:4"), claim("invitations", "crew:5")]);
    expect(last.flat()).toHaveLength(1);
  });

  it("never across a block, to an unconfirmed address, or with a private profile's name", async () => {
    expectOk(await admin.from("creators").update({ visibility: "private" }).eq("id", asha.creatorId).select("id"));
    expect(await claim("invitations", "crew:6")).toEqual([{ email: ben.email, sender: null }]);
    expectOk(await loose(admin).from("creator_blocks").insert({ blocker_creator_id: ben.creatorId, blocked_creator_id: asha.creatorId }).select("blocker_creator_id"));
    expect(await claim("invitations", "crew:7")).toEqual([]);
    expect(await claim("invitations", "crew:7", asha, ben)).toEqual([]);
    const made = await admin.auth.admin.createUser({ email: `unconfirmed-${Date.now()}@wonder.test`, password: `pw-${randomUUID()}`, email_confirm: false });
    const { id } = expectOk(await admin.from("creators").select("id").eq("user_id", made.data.user!.id).single());
    expect(expectOk(await admin.rpc("email_notice_claim", { p_to: id, p_from: ben.creatorId, p_kind: "invitations", p_subject: "crew:8" }))).toEqual([]);
    await admin.auth.admin.deleteUser(made.data.user!.id);
  });

  it("is only the server's to ask", async () => {
    expectDenied(await ben.client.rpc("email_notice_claim", { p_to: ben.creatorId, p_from: asha.creatorId, p_kind: "invitations", p_subject: "x" }), "42501");
    expectDenied(await ben.client.from("email_notices").select("*"), "42501");
  });
});
