import { adminSelect, expect, pngBytes, test, uid, uploadViaInbox, type Page } from "./fixtures";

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
});
