import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getCreatorByHandle, saveAbout } from "@wonder/creator-identity";
import { createArtifact, publishCreation, saveCreatorPage } from "@wonder/creator-studio";
import type { Db as AppDb } from "@wonder/db";
import { adminClient, anonClient, cleanupTestCreators, createTestCreator, expectDenied, expectOk, loose, type TestCreator } from "./helpers";

// A handle a creator gives up stays theirs: old links keep finding them, and nobody else can take it.
const admin = adminClient();
const anon = anonClient();
const run = Date.now().toString(36);
const db = (x: TestCreator) => x.client as unknown as AppDb;
const rename = (x: TestCreator, handle: string) => saveAbout(db(x), x.creatorId, { displayName: "Maya", handle });
const work = async (h: string) => (await anon.rpc("public_work", { p_handle: h, p_slug: "low-tide" })).data as { creator: { handle: string } } | null;
const free = async (x: TestCreator, h: string) => expectOk(await x.client.rpc("handle_available", { p_handle: h }));
let a: TestCreator;
let b: TestCreator;

beforeAll(async () => {
  [a, b] = await Promise.all([createTestCreator("pastA"), createTestCreator("pastB")]);
  await rename(a, `one_${run}`);
  const poem = await createArtifact(db(a), a.creatorId, { artifactType: "poem", title: "Low Tide", content: "The sea\nsteps back.", authorKind: "creator", provenance: { origin: "typed" } });
  await publishCreation(db(a), a.creatorId, poem.id, { visibility: "public" });
  await rename(a, `two_${run}`);
  await rename(a, `three_${run}`);
});
afterAll(cleanupTestCreators);

describe("old links", () => {
  it("find the work under every earlier handle, whatever the case, and name the current one", async () => {
    for (const h of [`one_${run}`, `TWO_${run}`, `three_${run}`]) expect((await work(h))?.creator.handle).toBe(`three_${run}`);
  });

  it("find the Creator Page only while it is public", async () => {
    const page = async () => (await anon.rpc("public_creator_page", { p_handle: `one_${run}` })).data as { creator: { handle: string } } | null;
    expect(await page()).toBeNull();
    await saveCreatorPage(db(a), a.creatorId, { isPublished: true });
    expect((await page())?.creator.handle).toBe(`three_${run}`);
  });

  it("find the profile in the app, but never give away a hidden creator's new handle", async () => {
    expect((await getCreatorByHandle(db(b), `one_${run}`))?.creator.handle).toBe(`three_${run}`);
    expectOk(await admin.from("creators").update({ visibility: "private" }).eq("id", a.creatorId).select("id"));
    expect(await getCreatorByHandle(db(b), `one_${run}`)).toBeNull();
    expect(expectOk(await b.client.rpc("current_handle_of", { p_handle: `one_${run}` }))).toBeNull();
    expectOk(await admin.from("creators").update({ visibility: "creators_only" }).eq("id", a.creatorId).select("id"));
  });
});

describe("a handle someone gave up", () => {
  it("is taken for everyone else, by any way in", async () => {
    expect(await free(b, `one_${run}`)).toBe(false);
    await expect(rename(b, `one_${run}`)).rejects.toThrow(/taken/);
    // Straight at the table, as themselves and as the server.
    expect((await loose(b.client).from("creators").update({ handle: `one_${run}` }).eq("id", b.creatorId)).error?.code).toBe("23505");
    expect((await admin.from("creators").update({ handle: `one_${run}` }).eq("id", b.creatorId)).error?.code).toBe("23505");
  });

  it("is readable only by its owner, and written by nobody", async () => {
    const mine = expectOk(await loose(a.client).from("creator_past_handles").select("handle")) as Array<{ handle: string }>;
    expect(mine.map((h) => h.handle)).toEqual(expect.arrayContaining([`one_${run}`, `two_${run}`]));
    expect(expectOk(await loose(b.client).from("creator_past_handles").select("handle").eq("creator_id", a.creatorId))).toEqual([]);
    expectDenied(await loose(b.client).from("creator_past_handles").insert({ handle: `squat_${run}`, creator_id: b.creatorId }));
    expectDenied(await loose(b.client).from("creator_past_handles").delete().eq("handle", `one_${run}`));
  });

  it("can be taken back by its owner, and the one left behind is kept instead", async () => {
    expect(await free(a, `one_${run}`)).toBe(true);
    await rename(a, `one_${run}`);
    for (const h of [`one_${run}`, `two_${run}`, `three_${run}`]) expect((await work(h))?.creator.handle).toBe(`one_${run}`);
    expect(await free(b, `three_${run}`)).toBe(false);
  });

  it("goes to nobody when it is claimed at the moment it is given up", async () => {
    for (let i = 0; i < 8; i++) {
      const held = `race${i}_${run}`;
      await rename(a, held);
      await Promise.allSettled([rename(a, `after${i}_${run}`), loose(b.client).from("creators").update({ handle: held }).eq("id", b.creatorId)]);
      expect((await work(held))?.creator.handle).toBe(`after${i}_${run}`);
    }
  });

  it("is freed once ten newer ones are kept, and when the account goes", async () => {
    const c = await createTestCreator("pastC");
    for (let i = 0; i <= 11; i++) await rename(c, `c${i}_${run}`);
    expect(await free(b, `c0_${run}`)).toBe(true);
    expect(await free(b, `c1_${run}`)).toBe(false);
    expectOk(await admin.auth.admin.deleteUser(c.userId));
    expect(await free(b, `c1_${run}`)).toBe(true);
  });
});
