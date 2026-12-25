import { adminSelect, expect, pngBytes, seedCarousel, test, uid, uploadViaInbox, type Page } from "./fixtures";

// Deleting a picture a published page shows never leaves visitors an empty frame (docs/creator-publish.md).
async function publishedPicture(page: Page, tag: string) {
  const name = `harbour-${tag}`;
  await uploadViaInbox(page, [{ name: `${name}.png`, mimeType: "image/png", buffer: pngBytes(64) }]);
  let m: { id: string; storage_object_id: string } | undefined;
  await expect.poll(async () => (m = (await adminSelect<{ id: string; storage_object_id: string }>("creative_materials", `title=ilike.*${tag}*&security_status=eq.clean&select=id,storage_object_id`))[0])?.storage_object_id, { timeout: 30_000 }).toBeTruthy();
  const title = `Harbour ${tag}`;
  const art = (await (await page.request.post("/api/v1/artifacts", { data: { artifactType: "photo_essay", title, content: "Salt air.\n\nWarmer light.", materialIds: [m!.id] } })).json()).artifact as { id: string };
  const pub = (await (await page.request.post(`/api/v1/artifacts/${art.id}/publication`, { data: { visibility: "public" } })).json()).publication as { slug: string };
  return { materialId: m!.id, objectId: m!.storage_object_id, artifactId: art.id, title, slug: pub.slug };
}
const rows = (table: string, id: string) => adminSelect(table, `id=eq.${id}&select=id`);
/** Pictures the page has, and whether each one really arrives. */
const pictures = (guest: Page) =>
  guest.locator('main img[src*="/api/v1/media/"]').evaluateAll(async (els) =>
    Promise.all((els as HTMLImageElement[]).map(async (el) => (await fetch(el.src).catch(() => null))?.ok ?? false)),
  );

test.describe("Deleting a picture that's on a published page", () => {
  test("keep it on the page: visitors still see it, and the file goes when the page comes down", async ({ page, creator, browser }) => {
    const p = await publishedPicture(page, uid());
    // Never without a choice.
    expect((await page.request.delete(`/api/v1/materials/${p.materialId}?confirm=true`)).status()).toBe(409);
    expect(await rows("creative_materials", p.materialId)).toHaveLength(1);

    await page.goto("/materials?tab=ideas");
    await page.locator(`a[href="/materials/${p.materialId}"]`).first().click({ button: "right" });
    const dialog = page.getByRole("dialog", { name: /^Delete/ });
    await expect(dialog.getByText(`It’s on your published page “${p.title}”.`)).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Delete" })).toBeDisabled();
    await dialog.getByRole("radio", { name: /^Keep it on the page/ }).check();
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect(dialog).toBeHidden();
    expect(await rows("creative_materials", p.materialId)).toEqual([]);

    const guest = await (await browser.newContext()).newPage();
    await guest.goto(`/p/${creator.handle}/${p.slug}`);
    const seen = await pictures(guest);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).not.toContain(false);

    expect((await page.request.delete(`/api/v1/artifacts/${p.artifactId}/publication`)).ok()).toBe(true);
    await expect.poll(() => rows("storage_objects", p.objectId)).toEqual([]);
  });

  test("take it off the page too: the page stays without it, and the file is gone", async ({ page, creator, browser }) => {
    const p = await publishedPicture(page, uid());
    const guest = await (await browser.newContext()).newPage();
    await guest.goto(`/p/${creator.handle}/${p.slug}`);
    expect((await pictures(guest)).length).toBeGreaterThan(0);

    await page.goto("/materials?tab=ideas");
    await page.locator(`a[href="/materials/${p.materialId}"]`).first().click({ button: "right" });
    const dialog = page.getByRole("dialog", { name: /^Delete/ });
    await dialog.getByRole("radio", { name: /^Take it off the page too/ }).check();
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect(dialog).toBeHidden();
    expect(await rows("storage_objects", p.objectId)).toEqual([]);

    await guest.reload();
    await expect(guest.getByText("Warmer light.").first()).toBeVisible();
    expect(await pictures(guest)).toEqual([]);
  });

  test("take it off a Carousel: its slide loses it too, so updating the page doesn't bring it back", async ({ page, creator, browser }) => {
    const p = await publishedPicture(page, uid());
    const title = `Slides ${uid()}`;
    const art = (await (await page.request.post("/api/v1/artifacts", { data: { artifactType: "carousel", title, content: "First light\n\nSecond wind" } })).json()).artifact as { id: string };
    const [slideId] = await seedCarousel(creator.id, art.id, ["First light", "Second wind"]);
    // The photo goes on the first slide, as the Working Table puts it there: a copy of its own.
    const { workingSet } = (await (await page.request.post("/api/v1/studio-sessions", { data: { artifactId: art.id } })).json()) as { workingSet: { sessionId: string } };
    const base = `/api/v1/studio-sessions/${workingSet.sessionId}/sources`;
    expect((await page.request.post(base, { data: { items: [{ type: "material", id: p.materialId }] } })).ok()).toBe(true);
    const [source] = await adminSelect<{ id: string }>("studio_sources", `session_id=eq.${workingSet.sessionId}&source_id=eq.${p.materialId}&select=id`);
    const placed = await page.request.post(`${base}/${source!.id}/apply`, { data: { action: "slide_image", slideId } });
    expect(placed.ok(), await placed.text()).toBe(true);
    const [copy] = await adminSelect<{ storage_object_id: string; thumbnail_object_id: string }>("image_generation_assets", `source_material_id=eq.${p.materialId}&select=storage_object_id,thumbnail_object_id`);
    const publish = async () => ((await (await page.request.post(`/api/v1/artifacts/${art.id}/publication`, { data: { visibility: "public" } })).json()).publication as { slug: string }).slug;
    const slug = await publish();
    const guest = await (await browser.newContext()).newPage();
    const shows = async () => {
      await guest.goto(`/p/${creator.handle}/${slug}`);
      await expect(guest.getByText("First light").first()).toBeVisible();
      return (await guest.content()).includes(copy!.storage_object_id);
    };
    expect(await shows()).toBe(true);

    await page.goto("/materials?tab=ideas");
    await page.locator(`a[href="/materials/${p.materialId}"]`).first().click({ button: "right" });
    const dialog = page.getByRole("dialog", { name: /^Delete/ });
    await dialog.getByRole("radio", { name: /^Take it off those pages too/ }).check();
    await expect(dialog.getByText("it comes off your Carousel’s slides")).toBeVisible();
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect(dialog).toBeHidden();
    expect(await shows()).toBe(false);
    await expect.poll(() => adminSelect("storage_objects", `id=in.(${copy!.storage_object_id},${copy!.thumbnail_object_id})&select=id`)).toEqual([]);

    await publish();
    expect(await shows()).toBe(false);
    // The other slide keeps its picture.
    expect(await adminSelect("carousel_slides", `artifact_id=eq.${art.id}&asset_id=not.is.null&select=id`)).toHaveLength(1);
  });
});
