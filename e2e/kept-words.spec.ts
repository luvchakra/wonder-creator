import { adminPatch, adminSelect, creatorIdOf, expect, newCreator, test, uid, type Page } from "./fixtures";

/**
 * Words are never lost quietly, and pages hold up for the people who use them: a connection that drops, links the app
 * can't open, very long links on a phone, and a visitor whose clock and language aren't the server's.
 */
const post = async (page: Page, url: string, data: unknown) => {
  const r = await page.request.post(url, { data });
  expect(r.ok(), `${url} ${r.status()}`).toBe(true);
  return r.json();
};
const capture = (page: Page, text: string) => post(page, "/api/v1/capture", { kind: "note", clientId: crypto.randomUUID(), text });

test("the Studio says when words aren't saved, keeps them through a reload and saves them by itself", async ({ page, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource|ERR_FAILED/);
  await newCreator(page);
  const { artifact } = await post(page, "/api/v1/artifacts", { artifactType: "poem", title: "Harbour" });
  await page.goto(`/creations/${artifact.id}/studio`);
  const words = page.getByLabel("Poem text");
  await words.fill("first words");
  await expect(page.getByText("Autosaved").first()).toBeAttached();

  await page.route("**/api/v1/studio-sessions/**", (r) => r.abort());
  await words.fill("first words and the ones after");
  await expect(page.getByText("Not saved yet").first()).toBeAttached({ timeout: 10_000 });
  await expect(page.getByText("Autosaved")).toHaveCount(0);

  // Left with nothing on the server (the last request of a closing page may or may not arrive): this device kept them.
  await page.goto("/help");
  await adminPatch("studio_sessions", `artifact_id=eq.${artifact.id}`, { draft: null, draft_base_version_id: null, draft_saved_at: null });
  await page.goto(`/creations/${artifact.id}/studio`);
  await expect(words).toHaveValue("first words and the ones after");

  // The connection returns: they go without another keystroke.
  await page.unroute("**/api/v1/studio-sessions/**");
  await expect.poll(async () => (await adminSelect<{ draft: string | null }>("studio_sessions", `artifact_id=eq.${artifact.id}&select=draft`))[0]?.draft, { timeout: 45_000 }).toBe("first words and the ones after");
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("wc.studio.draft")).length)).toBe(0);
});

test("a field that saves itself tries again on its own", async ({ page, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource|ERR_FAILED/);
  await newCreator(page);
  const { materialId } = await capture(page, "A long enough note about the pier");
  await page.goto(`/materials/${materialId}`);
  let refused = 0;
  await page.route(`**/api/v1/materials/${materialId}`, (r) => (r.request().method() === "PATCH" && refused++ < 2 ? r.abort() : r.continue()));
  const field = page.locator("main textarea").first();
  await field.fill("A long enough note about the pier, and the lamp");
  await expect.poll(async () => (await adminSelect<{ text_content: string }>("creative_materials", `id=eq.${materialId}&select=text_content`))[0]?.text_content, { timeout: 30_000 }).toContain("and the lamp");
  expect(refused).toBeGreaterThan(2);
});

test("a note keeps every word, whatever its links are", async ({ page }) => {
  const me = await newCreator(page);
  const text = async (id: string) => (await adminSelect<{ text_content: string }>("creative_materials", `id=eq.${id}&select=text_content`))[0]?.text_content;
  for (const note of ["Dinner here http://10.0.0.1/menu", "http://192.168.1.1", `Many ${Array.from({ length: 23 }, (_, i) => `http://10.0.0.${i + 1}/`).join(" ")}`]) {
    const { materialId } = await capture(page, note);
    expect(await text(materialId)).toBe(note);
  }
  // Beside links it can open, the words stay whole and each link still becomes a Material.
  const both = `Dinner here https://example.com/${uid()} (see https://example.com/a_(b))`;
  const { materialId } = await capture(page, both);
  expect(await text(materialId)).toBe(both);
  const urls = await adminSelect<{ source_url: string }>("creative_materials", `creator_id=eq.${await creatorIdOf(me.id)}&type=eq.url&select=source_url`);
  expect(urls.map((u) => u.source_url)).toContain("https://example.com/a_(b)");
});

test("a long link wraps on a phone, in every place people paste one", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await newCreator(page);
  const link = ` https://maps.example.com/${"Ab9xQ7Lm2Zt".repeat(14)}`;
  const talk = await post(page, "/api/v1/open-conversations", { title: "How do you start", body: `See${link}`, intent: "ask", visibility: "public" });
  const talkId = talk.conversation?.id ?? talk.id;
  await post(page, `/api/v1/open-conversations/${talkId}/replies`, { body: `Try${link}` });
  const room = (await post(page, "/api/v1/projects", { title: "Songs", brief: `Six${link}`, status: "active" })).project.id;
  await post(page, `/api/v1/projects/${room}/tasks`, { title: `Watch${link.slice(0, 150)}`, description: `d${link}` });
  const poem = (await post(page, "/api/v1/artifacts", { artifactType: "poem", title: "Tide", content: `words${link}` })).artifact.id;
  const carousel = (await post(page, "/api/v1/artifacts", { artifactType: "carousel", title: "Tide", content: `words${link}` })).artifact.id;
  for (const path of [`/pulse/conversations/${talkId}`, `/rooms/${room}`, `/rooms/${room}?tab=tasks`, `/creations/${poem}`, `/creations/${poem}/context`, `/creations/${carousel}/studio`]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: path }).toBeLessThanOrEqual(1);
  }
});

test.describe("in India", () => {
  test.use({ timezoneId: "Asia/Kolkata", locale: "en-IN" });
  test("dates are the viewer's own day, and the page opens without redrawing itself", async ({ page }) => {
    // The console guard fails this test on React's hydration error.
    await newCreator(page);
    const { artifact } = await post(page, "/api/v1/artifacts", { artifactType: "poem", title: "Tide", content: "words" });
    await adminPatch("artifacts", `id=eq.${artifact.id}`, { created_at: "2026-11-30T20:00:00Z" }); // 1 December, 01:30 there
    const room = (await post(page, "/api/v1/projects", { title: "Songs", status: "active" })).project.id;
    await post(page, `/api/v1/projects/${room}/tasks`, { title: "Watch the tide", dueOn: "2030-03-04" });
    await page.goto(`/creations/${artifact.id}?details=1`);
    await expect(page.getByText("1 Dec 2026").first()).toBeAttached();
    await page.goto(`/rooms/${room}?tab=overview`);
    await expect(page.getByText(/4 Mar/).first()).toBeVisible();
    const { materialId } = await capture(page, "A note from just after midnight");
    await adminPatch("creative_materials", `id=eq.${materialId}`, { created_at: "2026-11-30T20:00:00Z" });
    await page.goto(`/materials/${materialId}`);
    await expect(page.getByText(/ · 1 Dec$/).first()).toBeAttached();
  });
});
