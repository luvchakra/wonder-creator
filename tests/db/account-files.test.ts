import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handOverSpacePictures, removeAccountFiles } from "@/lib/account-files";
import { handOverSpaces } from "@wonder/creator-projects";
import type { Db as AppDb } from "@wonder/db";
import { adminClient, cleanupTestCreators, createTestCreator, expectOk, textBlob, type TestCreator } from "./helpers";

/** An account's files when it is deleted (docs/security.md): all of its own, however many, and nobody else's. */
const admin = adminClient();
const service = admin as unknown as AppDb;
const store = admin.storage.from("creator-media");
let member: TestCreator;

const put = async (path: string) => expect((await store.upload(path, textBlob("x"), { contentType: "image/webp" })).error).toBeNull();
const names = async (folder: string) => expectOk(await store.list(folder, { limit: 1000 })).map((f) => f.name).sort();
const row = (c: TestCreator, path: string) => ({ creator_id: c.creatorId, bucket: "creator-media", path, mime_type: "image/webp", size_bytes: 1, sha256: "a".repeat(64), security_status: "clean" });
async function picture(c: TestCreator) {
  const path = `${c.creatorId}/community-${randomUUID()}.webp`;
  await put(path);
  return expectOk(await admin.from("storage_objects").insert(row(c, path)).select("id").single()).id;
}
async function community(owner: TestCreator, title: string) {
  const id = expectOk(await owner.client.from("projects").insert({ creator_id: owner.creatorId, title, visibility: "discoverable" }).select("id").single()).id;
  expectOk(await member.client.rpc("community_join", { p_project: id }));
  return id;
}

beforeAll(async () => {
  member = await createTestCreator("filesMember");
});
afterAll(async () => {
  await removeAccountFiles(service, member.creatorId);
  await cleanupTestCreators();
});

describe("deleting an account's files", () => {
  it("removes more than 1,000, with those in deeper folders, small versions and uploads with no row", async () => {
    const [leaver, other] = await Promise.all([createTestCreator("filesLeaver"), createTestCreator("filesOther")]);
    const paths = Array.from({ length: 1101 }, (_, i) => `${leaver.creatorId}/f${i}`);
    for (let i = 0; i < paths.length; i += 50) await Promise.all(paths.slice(i, i + 50).map(put));
    expectOk(await admin.from("storage_objects").insert(paths.map((p) => row(leaver, p))).select("id").limit(1));
    // What the API answers when asked for them all: the reason some used to stay.
    expect(expectOk(await admin.from("storage_objects").select("path").eq("creator_id", leaver.creatorId)).length).toBe(1000);
    const extra = [`${leaver.creatorId}/generated/${randomUUID()}/0-full.webp`, `${leaver.creatorId}/incoming-${randomUUID()}`, `_small/${leaver.creatorId}/a-240.webp`];
    const theirs = [`${other.creatorId}/mine`, `_small/${other.creatorId}/a-240.webp`];
    await Promise.all([...extra, ...theirs].map(put));

    expect(await removeAccountFiles(service, leaver.creatorId)).toBe(1104);
    expect(expectOk(await admin.rpc("account_files", { p_creator: leaver.creatorId }))).toEqual([]);
    expect(await names(leaver.creatorId)).toEqual([]);
    expect(await names(other.creatorId)).toEqual(["mine"]);
    expect(await names(`_small/${other.creatorId}`)).toEqual(["a-240.webp"]);
    await removeAccountFiles(service, other.creatorId);
  }, 60_000);

  it("a Community that stays keeps its picture, whether its owner or a moderator chose it", async () => {
    const leaver = await createTestCreator("filesHost");
    const handed = await community(leaver, "Handed over");
    const going = await community(leaver, "Going too");
    const moderated = expectOk(await member.client.from("projects").insert({ creator_id: member.creatorId, title: "Moderated", visibility: "discoverable" }).select("id").single()).id;
    expectOk(await leaver.client.rpc("community_join", { p_project: moderated }));
    expectOk(await admin.from("crew_members").update({ access: "admin" }).eq("creator_id", leaver.creatorId).neq("access", "owner").select("crew_id"));
    const [a, b, c] = [await picture(leaver), await picture(leaver), await picture(leaver)];
    for (const [p_project, p_object] of [[handed, a], [going, b], [moderated, c]] as const) expect((await leaver.client.rpc("community_set_avatar", { p_project, p_object })).error).toBeNull();
    expectOk(await admin.from("storage_objects").update({ kept_for_pages_at: new Date().toISOString() }).eq("id", a).select("id"));

    await handOverSpaces(service, leaver.creatorId, [{ id: handed, to: member.creatorId }, { id: going, to: null }]);
    expect(await handOverSpacePictures(service, leaver.creatorId)).toBe(2);
    await removeAccountFiles(service, leaver.creatorId);
    expect((await admin.auth.admin.deleteUser(leaver.userId)).error).toBeNull();

    for (const [project, object] of [[handed, a], [moderated, c]] as const) {
      expect(expectOk(await admin.from("projects").select("avatar_object_id").eq("id", project).single()).avatar_object_id).toBe(object);
      const o = expectOk(await admin.from("storage_objects").select("creator_id, path, kept_for_pages_at").eq("id", object).single());
      expect([o.creator_id, o.kept_for_pages_at]).toEqual([member.creatorId, null]);
      expect((await store.download(o.path)).error).toBeNull();
    }
    expect(await names(leaver.creatorId)).toEqual([]);
    expect((await admin.from("storage_objects").select("id").eq("id", b)).data).toEqual([]);
  });

  it("a picture whose file is already gone doesn't stop the account from going", async () => {
    const leaver = await createTestCreator("filesHollow");
    const id = await community(leaver, "Hollow");
    const object = expectOk(await admin.from("storage_objects").insert(row(leaver, `${leaver.creatorId}/community-gone.webp`)).select("id").single()).id;
    expect((await leaver.client.rpc("community_set_avatar", { p_project: id, p_object: object })).error).toBeNull();
    await handOverSpaces(service, leaver.creatorId, [{ id, to: member.creatorId }]);
    expect(await handOverSpacePictures(service, leaver.creatorId)).toBe(0);
    expect(await removeAccountFiles(service, leaver.creatorId)).toBe(0);
  });
});
