import sharp from "sharp";
import { adminSelect, creatorIdOf, expect, test } from "./fixtures";

// Cards and avatars load a small version of a picture, not the original (docs/performance.md › Small pictures).

/** A detailed photo, big enough that loading it for a card would hurt. */
const photo = () => sharp({ create: { width: 2400, height: 1800, channels: 3, background: "#c98", noise: { type: "gaussian", mean: 140, sigma: 25 } } }).jpeg({ quality: 85 }).toBuffer();

test("a card and an avatar load small versions; the picture's own page loads the original; deleting removes them", async ({ page, creator }) => {
  const original = await photo();
  const avatar = await page.request.post("/api/v1/creators/avatar", { multipart: { file: { name: "me.jpg", mimeType: "image/jpeg", buffer: original } } });
  expect(avatar.ok()).toBe(true);
  await page.goto("/materials");
  const face = page.locator('header img[src*="/api/v1/media/"]').first();
  await expect(face).toHaveAttribute("src", /&w=240$/);
  await expect.poll(() => face.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(240);

  const sent = await page.request.post("/api/v1/send", { multipart: { files: { name: "harbour.jpg", mimeType: "image/jpeg", buffer: original } } });
  expect(sent.ok(), await sent.text()).toBe(true);
  await page.goto("/materials?type=images");
  const card = page.locator('main img[src*="/api/v1/media/"]').first();
  await expect(card).toHaveAttribute("src", /&w=640$/);
  await expect.poll(() => card.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(640);
  const link = (await card.getAttribute("src"))!;
  const small = await page.request.get(link);
  expect(small.headers()["content-type"]).toBe("image/webp");
  expect((await small.body()).byteLength).toBeLessThan(original.byteLength / 5);

  // Only the sizes we make, and never without the link's own signature.
  expect((await page.request.get(link.replace("w=640", "w=641"))).status()).toBe(404);
  expect((await page.request.get(link.replace(/s=[^&]+/, "s=forged"))).status()).toBe(404);

  const creatorId = await creatorIdOf(creator.id);
  const [m] = await adminSelect<{ id: string }>("creative_materials", `creator_id=eq.${creatorId}&type=eq.image&select=id`);
  await page.goto(`/materials/${m!.id}`);
  await expect.poll(() => page.locator('main img[src*="/api/v1/media/"]').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(2400);

  // On a Scrapbook post too, where the browser can now keep it.
  expect((await page.request.post("/api/v1/scrapbook", { data: { body: "Harbour at noon", materialIds: [m!.id] } })).ok()).toBe(true);
  await page.goto("/scrapbook");
  const posted = page.locator('main img[src*="/api/v1/media/"]').first();
  await expect(posted).toHaveAttribute("src", /&w=640$/);
  await expect.poll(() => posted.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(640);

  expect((await page.request.delete(`/api/v1/materials/${m!.id}?confirm=true`)).ok()).toBe(true);
  const store = `${process.env.E2E_SUPABASE_URL}/storage/v1/object/list/creator-media`;
  const key = process.env.E2E_SUPABASE_SECRET_KEY!;
  await expect
    .poll(async () => ((await (await page.request.post(store, { headers: { apikey: key, authorization: `Bearer ${key}` }, data: { prefix: `_small/${creatorId}`, limit: 100 } })).json()) as Array<{ name: string }>).filter((f) => f.name.includes("-640")).length)
    .toBe(0);
});
