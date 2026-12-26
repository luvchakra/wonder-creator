import { expect, test, uid } from "./fixtures";

// A Creation's label says what the public can really see: from publishing, through link-only, to taking it down.
test("a published Creation says so everywhere, with a way to its page, and stops when it's taken down", async ({ page, creator, browser }) => {
  const title = `Harbour Lights ${uid()}`;
  const art = (await (await page.request.post("/api/v1/artifacts", { data: { artifactType: "poem", title, content: "The harbour keeps\nits lights on." } })).json()).artifact as { id: string };
  // The Creation's card, not the Back link (it leads to the same Creation when that's the page before).
  const card = page.locator(`main a[href="/creations/${art.id}"]:not([aria-label^="Back to"])`);
  const strip = page.getByRole("banner").getByRole("status");

  await page.goto(`/creations/${art.id}`);
  await expect(page.getByText(/v1 · In Progress · Private/)).toBeVisible();

  // Publish from its Publish page, then go back: nothing stale.
  await page.goto(`/creations/${art.id}/publish`);
  const on = page.getByRole("region", { name: "On your page" });
  await on.getByRole("button", { name: "Publish…" }).click();
  await page.getByRole("dialog", { name: `Publish ${title}` }).getByRole("button", { name: "Publish", exact: true }).click();
  await expect(on).toContainText("published version 1");
  await page.goto(`/creations/${art.id}`);
  const live = page.getByRole("link", { name: /^Published · Public/ });
  await expect(live).toBeVisible();
  await expect(page.getByText(/In Progress|Private/)).toHaveCount(0);
  await expect(strip).toHaveAttribute("aria-label", /Published · Public/);
  const path = (await live.getAttribute("href"))!;
  expect(path).toMatch(new RegExp(`^/p/${creator.handle}/`));
  const guest = await (await browser.newContext()).newPage();
  expect((await guest.goto(path))!.status()).toBe(200);

  await page.goto("/materials?tab=created");
  await expect(card).toContainText("Published");
  await page.goto("/materials?tab=progress");
  await expect(card).toHaveCount(0);

  // Only people with the link.
  expect((await page.request.patch(`/api/v1/artifacts/${art.id}/publication`, { data: { visibility: "unlisted" } })).ok()).toBe(true);
  await page.goto(`/creations/${art.id}`);
  await expect(page.getByRole("link", { name: /^Published · Anyone with the link/ })).toBeVisible();

  // Taken down: back to what it was, and the page is gone.
  await page.goto(`/creations/${art.id}/publish`);
  await on.getByRole("button", { name: "More for the published version" }).click();
  await page.getByRole("menuitem", { name: "Unpublish" }).click();
  await expect(on).toContainText("Taken down");
  await page.goto(`/creations/${art.id}`);
  await expect(page.getByText(/v1 · In Progress · Private/)).toBeVisible();
  expect((await guest.goto(path))!.status()).toBe(404);
  await page.goto("/materials?tab=progress");
  await expect(card).toContainText("In progress");
});
