import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { addTemplateParts, claimPart, createProject, handOverSpaces, inviteToCrew, inviteToPart, listParts, respondToCrew, respondToPart, setCrewRole, sharedSpaces, startCrew } from "@wonder/creator-projects";
import type { Db as AppDb } from "@wonder/db";
import { adminClient, cleanupTestCreators, createTestCreator, expectDenied, expectOk, loose, PUBLISHABLE_KEY, SUPABASE_URL, type TestCreator } from "./helpers";
import { createClient } from "@supabase/supabase-js";

/**
 * Deleting an account (docs/security.md): a Creative Room or Community that others are in outlives its owner when the
 * owner hands it over, and nothing shared goes without the owner having chosen that. Then the emailed codes that stand
 * in for a password.
 */
const admin = adminClient();
const db = (x: TestCreator) => x.client as unknown as AppDb;
const service = admin as unknown as AppDb;
let ana: TestCreator;
let ben: TestCreator;
let cy: TestCreator;
let outsider: TestCreator;

beforeAll(async () => {
  [ana, ben, cy, outsider] = await Promise.all(["delAna", "delBen", "delCy", "delOut"].map((l) => createTestCreator(l)));
});
afterAll(cleanupTestCreators);

const leave = async (c: TestCreator) => expect((await admin.auth.admin.deleteUser(c.userId)).error).toBeNull();
async function community(owner: TestCreator, title: string) {
  const id = expectOk(await owner.client.from("projects").insert({ creator_id: owner.creatorId, title, visibility: "discoverable" }).select("id").single()).id;
  for (const m of [ana, ben]) expectOk(await m.client.rpc("community_join", { p_project: id }));
  return id;
}

describe("spaces an owner shares", () => {
  it("lists only the caller's own spaces that somebody else is in, moderators first", async () => {
    const owner = await createTestCreator("delOwner1");
    const shared = await community(owner, "Night Poets");
    await createProject(db(owner), owner.creatorId, { title: "Only me here", brief: "" });
    const crew = expectOk(await owner.client.from("crews").select("id").eq("project_id", shared).single());
    await setCrewRole(db(owner), crew.id, { creatorId: ben.creatorId, access: "admin" });
    const spaces = await sharedSpaces(db(owner));
    expect(spaces.map((s) => [s.title, s.community, s.peopleCount])).toEqual([["Night Poets", true, 2]]);
    expect(spaces[0]!.people.map((p) => [p.id, p.access])).toEqual([[ben.creatorId, "admin"], [ana.creatorId, "member"]]);
    // A member's own list doesn't hold somebody else's community.
    expect((await sharedSpaces(db(ana))).some((s) => s.id === shared)).toBe(false);
  });

  it("a Community handed over outlives its owner: same members, new owner in charge, and told so", async () => {
    const owner = await createTestCreator("delOwner2");
    const id = await community(owner, "River Songs");
    const topic = expectOk(await ben.client.from("open_conversations").insert({ creator_id: ben.creatorId, title: "Which river?", intent: "discuss", visibility: "community" }).select("id").single()).id;
    expectOk(await ben.client.rpc("open_conversation_link", { p_conversation: topic, p_kind: "project", p_target: id }));

    expect(await handOverSpaces(service, owner.creatorId, [{ id, to: ana.creatorId }])).toBe(1);
    await leave(owner);

    const card = expectOk(await ben.client.rpc("community_card", { p_project: id }))[0]!;
    expect([card.title, card.owner_id, card.member_count, card.is_member]).toEqual(["River Songs", ana.creatorId, 2, true]);
    expect(expectOk(await ben.client.from("open_conversation_links").select("conversation_id").eq("project_id", id))).toEqual([{ conversation_id: topic }]);
    // The new owner can do what only an owner can; a member still can't.
    expectDenied(await ben.client.rpc("community_set_privacy", { p_project: id, p_privacy: "private" }));
    expect((await ana.client.rpc("community_set_privacy", { p_project: id, p_privacy: "private" })).error).toBeNull();
    const feed = async (c: TestCreator) => (expectOk(await c.client.rpc("notifications_feed")) as unknown as { handed_over: Array<{ project_id: string }> }).handed_over;
    expect((await feed(ana)).map((h) => h.project_id)).toContain(id);
    expect((await feed(ben)).map((h) => h.project_id)).not.toContain(id);
  });

  it("a Creative Room keeps its parts and the people on them", async () => {
    const owner = await createTestCreator("delOwner3");
    const p = await createProject(db(owner), owner.creatorId, { title: "Platform 9", brief: "", status: "active" });
    await addTemplateParts(db(owner), owner.creatorId, p.id, "song");
    const crew = await startCrew(db(owner), owner.creatorId, p.id, { purpose: "" });
    await inviteToCrew(db(owner), crew.id, { creatorId: ana.creatorId, access: "member" });
    await respondToCrew(db(ana), crew.id, true);
    const parts = await listParts(db(owner), p.id, owner.creatorId);
    await claimPart(db(ana), parts[0]!.id);
    await handOverSpaces(service, owner.creatorId, [{ id: p.id, to: ana.creatorId }]);
    await leave(owner);
    const left = await listParts(db(ana), p.id, ana.creatorId);
    expect(left.map((x) => x.id).sort()).toEqual(parts.map((x) => x.id).sort());
    expect(expectOk(await ana.client.from("crew_members").select("creator_id, access").eq("crew_id", crew.id))).toEqual([{ creator_id: ana.creatorId, access: "owner" }]);
  });

  it("someone on one part only counts as sharing the Room, and can take it over", async () => {
    const owner = await createTestCreator("delOwner4");
    const p = await createProject(db(owner), owner.creatorId, { title: "One voice", brief: "", status: "active" });
    await addTemplateParts(db(owner), owner.creatorId, p.id, "song");
    const [part] = await listParts(db(owner), p.id, owner.creatorId);
    await admin.from("creators").update({ visibility: "public" }).eq("id", cy.creatorId);
    await inviteToPart(db(owner), part!.id, { creatorId: cy.creatorId });
    await respondToPart(db(cy), part!.id, true);
    expect((await sharedSpaces(db(owner)))[0]?.people).toEqual([expect.objectContaining({ id: cy.creatorId, access: "part" })]);
    await handOverSpaces(service, owner.creatorId, [{ id: p.id, to: cy.creatorId }]);
    await leave(owner);
    expect(expectOk(await cy.client.from("projects").select("creator_id").eq("id", p.id).single()).creator_id).toBe(cy.creatorId);
  });

  it("refuses an undecided space or an outsider, and then moves nothing at all", async () => {
    const owner = await createTestCreator("delOwner5");
    const [a, b] = [await community(owner, "First"), await community(owner, "Second")];
    await expect(handOverSpaces(service, owner.creatorId, [{ id: a, to: ana.creatorId }])).rejects.toMatchObject({ code: "conflict" });
    await expect(handOverSpaces(service, owner.creatorId, [{ id: a, to: ana.creatorId }, { id: b, to: outsider.creatorId }])).rejects.toMatchObject({ code: "conflict" });
    const owners = expectOk(await admin.from("projects").select("creator_id").in("id", [a, b]));
    expect(owners.map((o) => o.creator_id)).toEqual([owner.creatorId, owner.creatorId]);
    // Somebody else's space named in the choices is ignored.
    const other = await community(cy, "Not yours");
    expect(await handOverSpaces(service, owner.creatorId, [{ id: a, to: null }, { id: b, to: null }, { id: other, to: ana.creatorId }])).toBe(0);
    expect(expectOk(await admin.from("projects").select("creator_id").eq("id", other).single()).creator_id).toBe(cy.creatorId);
    await leave(owner);
    expect(expectOk(await admin.from("projects").select("id").in("id", [a, b]))).toEqual([]);
  });
});

describe("codes for people without a password", () => {
  const H = (n: number) => String(n).repeat(64).slice(0, 64);
  const store = async (u: string, action: string, hash: string) => expectOk(await admin.rpc("step_up_code_store", { p_user: u, p_action: action, p_hash: hash }));
  const use = async (u: string, action: string, hash: string) => expectOk(await admin.rpc("step_up_code_use", { p_user: u, p_action: action, p_hash: hash }));

  it("knows who has a password, and says so only about the caller", async () => {
    expect(expectOk(await ana.client.rpc("account_has_password"))).toBe(true);
    const email = `nopass-${randomUUID()}@wonder.test`;
    // An invitation makes a user with no password, as Google does; one made directly is given a random one.
    const made = await admin.auth.admin.generateLink({ type: "invite", email });
    await admin.auth.admin.updateUserById(made.data.user!.id, { email_confirm: true });
    const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const client = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    expect((await client.auth.verifyOtp({ token_hash: link.data.properties!.hashed_token, type: "magiclink" })).error).toBeNull();
    expect((await client.rpc("account_has_password")).data).toBe(false);
    await admin.auth.admin.deleteUser(made.data.user!.id);
  });

  it("works once, for its own action and person only", async () => {
    expect(await store(ana.userId, "delete your account", H(1))).toBe(true);
    expect(await use(ana.userId, "issue a refund", H(1))).toBe("expired");
    expect(await use(ben.userId, "delete your account", H(1))).toBe("expired");
    expect(await use(ana.userId, "delete your account", H(2))).toBe("wrong");
    expect(await use(ana.userId, "delete your account", H(1))).toBe("ok");
    expect(await use(ana.userId, "delete your account", H(1))).toBe("expired");
  });

  it("stops after five wrong tries, even for the right code, and after ten minutes", async () => {
    await store(ben.userId, "issue a refund", H(1));
    const answers: unknown[] = [];
    for (let i = 0; i < 5; i++) answers.push(await use(ben.userId, "issue a refund", H(2)));
    expect(answers).toEqual(["wrong", "wrong", "wrong", "wrong", "expired"]);
    expect(await use(ben.userId, "issue a refund", H(1))).toBe("expired");
    // Used up, so a new one goes out at once; and one that still works isn't sent twice within a minute.
    expect(await store(ben.userId, "issue a refund", H(3))).toBe(true);
    expect(await store(ben.userId, "issue a refund", H(4))).toBe(false);
    expectOk(await loose(admin).from("step_up_codes").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("user_id", ben.userId).select("user_id"));
    expect(await use(ben.userId, "issue a refund", H(3))).toBe("expired");
  });
});
