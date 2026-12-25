import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMaterial, deleteMaterial } from "@wonder/creator-library";
import { createArtifact, materialPublicUses, publishCreation, saveCreatorPage, takeMaterialOffCarousels, takeMaterialOffPages, unpublishCreation, type PublishedSnapshot } from "@wonder/creator-studio";
import type { Db as AppDb } from "@wonder/db";
import { adminClient, anonClient, cleanupTestCreators, createTestCreator, expectDenied, expectOk, loose, registerStorageObject, type TestCreator } from "./helpers";

// Deleting a Material a published page shows (docs/creator-publish.md): the page keeps the file, or it comes off the page.
const admin = adminClient();
const anon = anonClient();
let a: TestCreator;
let b: TestCreator;
let handle: string;
const db = (x: TestCreator) => x.client as unknown as AppDb;
const work = async (slug: string) => (await anon.rpc("public_work", { p_handle: handle, p_slug: slug })).data as { snapshot: PublishedSnapshot; revision: { number: number }; manifest: { coverObjectId?: string } } | null;
const released = async () => expectOk(await admin.rpc("published_files_released", { p_creator: a.creatorId })).map((f) => f.id);

async function picture(title: string) {
  const objectId = await registerStorageObject(a);
  expectOk(await admin.from("storage_objects").update({ security_status: "clean" }).eq("id", objectId).select("id"));
  const m = await createMaterial(db(a), a.creatorId, { type: "image", title, storageObjectId: objectId, provenance: { origin: "typed" } });
  return { id: m.id, objectId };
}
async function publishWith(title: string, content: string, pics: Array<{ id: string }>) {
  const art = await createArtifact(db(a), a.creatorId, { artifactType: "photo_essay", title, content, authorKind: "creator", provenance: { origin: "typed" }, sources: pics.map((p) => ({ type: "material" as const, id: p.id, relationship: "created_from" as const })) });
  await publishCreation(db(a), a.creatorId, art.id, { visibility: "public" });
  return art.id;
}

beforeAll(async () => {
  [a, b] = await Promise.all([createTestCreator("pubFilesA"), createTestCreator("pubFilesB")]);
  handle = `pf${Date.now().toString(36)}`;
  expectOk(await admin.from("creators").update({ handle }).eq("id", a.creatorId).select("id"));
});
afterAll(cleanupTestCreators);

describe("a Material on a published page", () => {
  it("is found on live pages only, by its owner only", async () => {
    const [pic, unused] = [await picture("Harbour"), await picture("Unused")];
    const art = await publishWith("Harbour days", "Salt air.", [pic]);
    expect((await materialPublicUses(db(a), pic.id)).pages).toMatchObject([{ artifactId: art, title: "Harbour days", comesDown: false }]);
    expect((await materialPublicUses(db(a), unused.id)).pages).toEqual([]);
    expect(await materialPublicUses(db(b), pic.id)).toMatchObject({ objectIds: [], pages: [], moments: 0 });
    await unpublishCreation(db(a), art);
    expect((await materialPublicUses(db(a), pic.id)).pages).toEqual([]);
  });

  it("kept: the page and its file stay, and the file is let go once no live page shows it", async () => {
    const pic = await picture("Lighthouse");
    const [one, two] = [await publishWith("Lighthouse one", "Words.", [pic]), await publishWith("Lighthouse two", "Words.", [pic])];
    expectOk(await admin.from("storage_objects").update({ kept_for_pages_at: new Date().toISOString() }).eq("id", pic.objectId).select("id"));
    // Its Material is still there: never let go, whatever the mark says.
    expect(await released()).not.toContain(pic.objectId);
    expect(await deleteMaterial(db(a), pic.id, { keepFile: true })).toBeNull();
    expect((await work("lighthouse-one"))?.snapshot.coverObjectId).toBe(pic.objectId);
    expect(expectOk(await admin.from("storage_objects").select("id").eq("id", pic.objectId))).toHaveLength(1);
    expect(await released()).not.toContain(pic.objectId);
    // One page updated from the Creation, which no longer has it; the other still shows it.
    await publishCreation(db(a), a.creatorId, one, { visibility: "public" });
    expect(JSON.stringify((await work("lighthouse-one"))?.snapshot)).not.toContain(pic.objectId);
    expect(await released()).not.toContain(pic.objectId);
    expectOk(await a.client.from("artifacts").delete().eq("id", two).select("id"));
    expect(await released()).toContain(pic.objectId);
  });

  it("taken off: a new revision without it, everything else as published; the old one is untouched", async () => {
    const [gone, stays] = [await picture("Ex"), await picture("Sea")];
    const art = await publishWith("Two pictures", "First.\n\nSecond.", [gone, stays]);
    await takeMaterialOffPages(db(a), gone.id);
    const seen = await work("two-pictures");
    expect(seen?.revision.number).toBe(2);
    expect(JSON.stringify(seen)).not.toContain(gone.objectId);
    expect(seen?.snapshot.content).toBe("First.\n\nSecond.");
    expect(seen?.snapshot.images?.map((i) => i.objectId)).toEqual([stays.objectId]);
    expect(seen?.manifest.coverObjectId).toBe(stays.objectId);
    const revisions = expectOk(await a.client.from("published_revisions").select("revision_number, snapshot").eq("artifact_id", art).order("revision_number"));
    expect(revisions).toHaveLength(2);
    expect(JSON.stringify(revisions[0]!.snapshot)).toContain(gone.objectId);
  });

  it("taken off a page with nothing else on it: the page comes down", async () => {
    const pic = await picture("Only");
    await publishWith("Only a picture", "", [pic]);
    expect((await materialPublicUses(db(a), pic.id)).pages).toMatchObject([{ comesDown: true }]);
    await takeMaterialOffPages(db(a), pic.id);
    expect(await work("only-a-picture")).toBeNull();
  });

  it("a Carousel slide's copy of it counts too", async () => {
    const [pic, copy, thumb] = [await picture("Original"), await registerStorageObject(a), await registerStorageObject(a)];
    expectOk(await admin.from("storage_objects").update({ security_status: "clean" }).in("id", [copy, thumb]).select("id"));
    const art = await createArtifact(db(a), a.creatorId, { artifactType: "carousel", title: "Slides", content: "One.", authorKind: "creator", provenance: { origin: "typed" } });
    const gen = expectOk(await loose(admin).from("image_generations").insert({ creator_id: a.creatorId, artifact_id: art.id, purpose: "carousel", context_hash: "0".repeat(64), aspect_ratio: "4:5", quality_intent: "standard", status: "complete", provider: "test", model: "test", prompt_version: "1", routing_version: "1", requested_count: 1 }).select("id").single()) as { id: string };
    const asset = expectOk(await loose(admin).from("image_generation_assets").insert({ generation_id: gen.id, creator_id: a.creatorId, storage_object_id: copy, thumbnail_object_id: thumb, width: 10, height: 10, sequence: 0, source_material_id: pic.id }).select("id").single()) as { id: string };
    expectOk(await admin.from("carousels").insert({ artifact_id: art.id, creator_id: a.creatorId, requested_count: 3, aspect_ratio: "4:5", visual_style: "auto" }).select("artifact_id"));
    expectOk(await admin.from("carousel_slides").insert({ artifact_id: art.id, creator_id: a.creatorId, order_index: 0, source_text: "One", display_text: "One", asset_id: asset.id }).select("id"));
    // Split from the first: the same copy, no words of its own.
    expectOk(await admin.from("carousel_slides").insert({ artifact_id: art.id, creator_id: a.creatorId, order_index: 1, asset_id: asset.id }).select("id"));
    await publishCreation(db(a), a.creatorId, art.id, {});
    expect((await work("slides"))?.snapshot.slides?.[0]?.objectId).toBe(copy);
    expect((await materialPublicUses(db(a), pic.id)).pages).toMatchObject([{ artifactId: art.id, onSlides: true }]);
    // Only the Carousels asked about, and only their owner's copies.
    await takeMaterialOffCarousels(admin as unknown as AppDb, b.creatorId, pic.id, [art.id]);
    await takeMaterialOffCarousels(admin as unknown as AppDb, a.creatorId, pic.id, []);
    const onSlides = async () => expectOk(await admin.from("carousel_slides").select("asset_id").eq("artifact_id", art.id).order("order_index")).map((s) => s.asset_id);
    expect(await onSlides()).toEqual([asset.id, asset.id]);

    await takeMaterialOffCarousels(admin as unknown as AppDb, a.creatorId, pic.id, [art.id]);
    // The page still shows the copy, so its file stays until the page lets go too.
    expect(await released()).not.toContain(copy);
    await takeMaterialOffPages(db(a), pic.id);
    expect((await work("slides"))?.snapshot.slides).toMatchObject([{ objectId: null, text: "One" }]);
    expect(await released()).toEqual(expect.arrayContaining([copy, thumb]));
    // Updating the page from the Creation doesn't bring it back, or an empty slide.
    expect(await onSlides()).toEqual([null, null]);
    await publishCreation(db(a), a.creatorId, art.id, {});
    const updated = await work("slides");
    expect(updated?.revision.number).toBe(3);
    expect(updated?.snapshot.slides).toMatchObject([{ objectId: null, text: "One" }]);
    expect(updated?.snapshot.slides).toHaveLength(1);
    expect(JSON.stringify(updated)).not.toContain(copy);
  });

  it("says when a Moment on the Creator Page shows it", async () => {
    const pic = await picture("Platform");
    const post = expectOk(await a.client.from("scrapbook_posts").insert({ creator_id: a.creatorId, body: "Dawn.", visibility: "public" }).select("id").single()).id;
    expectOk(await admin.from("scrapbook_attachments").insert({ creator_id: a.creatorId, post_id: post, material_id: pic.id }).select("id"));
    await saveCreatorPage(db(a), a.creatorId, { isPublished: true, publicMomentIds: [post] });
    expect((await materialPublicUses(db(a), pic.id)).moments).toBe(1);
  });

  it("creators can't mark files or ask what is let go", async () => {
    const pic = await picture("Mine");
    expectDenied(await a.client.rpc("published_files_released", { p_creator: a.creatorId }));
    await a.client.from("storage_objects").update({ kept_for_pages_at: new Date().toISOString() }).eq("id", pic.objectId);
    expect(expectOk(await admin.from("storage_objects").select("kept_for_pages_at").eq("id", pic.objectId).single()).kept_for_pages_at).toBeNull();
  });
});
