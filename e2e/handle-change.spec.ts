import { expect, test, uid } from "./fixtures";

// Links outlive names: a page shared under an old handle opens under the new one.
test("links shared before a handle change still open, for visitors and in the app", async ({ page, creator, browser }) => {
  const art = (await (await page.request.post("/api/v1/artifacts", { data: { artifactType: "poem", title: `Low Tide ${uid()}`, content: "The sea\nsteps back." } })).json()).artifact as { id: string };
  const published = await page.request.post(`/api/v1/artifacts/${art.id}/publication`, { data: { visibility: "public" } });
  expect(published.ok()).toBe(true);
  await page.goto(`/creations/${art.id}`);
  const old = (await page.getByRole("link", { name: /^Published · Public/ }).getAttribute("href"))!;
  expect(old).toContain(`/p/${creator.handle}/`);

  // Settings says what happens before anything is saved.
  const next = `n${Date.now().toString(36)}`;
  await page.goto("/settings?section=profile");
  await page.getByLabel("Handle", { exact: true }).fill(next);
  await expect(page.getByText(`Links with @${creator.handle} will still open your pages`)).toBeVisible();
  const saved = page.waitForResponse((r) => r.url().endsWith("/creators/me/about") && r.request().method() === "PUT");
  await page.getByRole("button", { name: /^Save/ }).first().click();
  expect((await saved).ok()).toBe(true);

  const guest = await (await browser.newContext()).newPage();
  const now = old.replace(`/p/${creator.handle}/`, `/p/${next}/`);
  const hop = await guest.request.get(old, { maxRedirects: 0 });
  expect(hop.status()).toBe(307);
  expect(hop.headers().location).toBe(now);
  expect((await guest.goto(old))!.status()).toBe(200);
  await expect(guest).toHaveURL(new RegExp(`${now}$`));
  expect((await guest.request.get(`${old}/opengraph-image`)).headers()["content-type"]).toContain("image/png");
  expect((await guest.goto(`/p/${creator.handle}/never-was`))!.status()).toBe(404);

  await page.goto(`/creators/${creator.handle}?tab=creations`);
  await expect(page).toHaveURL(new RegExp(`/creators/${next}\\?tab=creations$`));
  await page.goto(`/creators/${creator.handle}/followers`);
  await expect(page).toHaveURL(new RegExp(`/creators/${next}/followers$`));
});
