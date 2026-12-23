import { expect, test, uid } from "./fixtures";

test.describe("Home Canvas", () => {
  // Home is a menu (owner, 12 Dec 2026: "my creations, my communities, etc. should follow the same structure as the first
  // four… no sub menus or any sub information"): two cards of plain rows, each opening its own page.
  test("is two cards of plain rows, each opening its page, with nothing listed inside them", async ({ page, creator }) => {
    void creator;
    const title = `Harbour lights ${uid()}`;
    expect((await page.request.post("/api/v1/artifacts", { data: { artifactType: "poem", title } })).ok()).toBe(true);
    expect((await page.request.post("/api/v1/communities", { data: { title: `Tin roof makers ${uid()}` } })).ok()).toBe(true);
    await page.goto("/");
    // The supplied artwork: one decorative floral corner, and the watercolor motif on the Palette trigger — both hidden
    // from assistive tech (the trigger keeps its own name).
    await expect(page.locator('main img[src*="/brand/watercolor/floral-corner"]')).toHaveAttribute("aria-hidden", "true");
    await expect(page.getByRole("button", { name: "Open Creative Palette" }).locator('img[src*="/brand/kit/palette-button-master"]')).toHaveAttribute("alt", "");

    const doors = page.getByRole("navigation", { name: "Your captures, Scrapbook, Creations and Communities" });
    // Order (owner, 12 Dec 2026): the creator's own work and people first, then Books, Rooms, Trending and Pulse.
    await expect(doors.getByRole("link")).toHaveText([/My captures/, /My Scrapbook/, /My Creations/, /My Communities/]);
    await expect(doors.getByRole("link", { name: /My Scrapbook/ })).toHaveAttribute("href", "/scrapbook");
    await expect(doors.getByRole("link", { name: /My Communities/ })).toHaveAttribute("href", "/pulse?filter=communities");

    const places = page.getByRole("navigation", { name: "Books, Rooms, Videos, Trending and Pulse" });
    await expect(places.getByRole("link")).toHaveText([/Books/, /Creative Rooms/, /Teasers & videos/, /Trending/, /Pulse/, /My Testimonials/]);
    await expect(places.getByRole("link", { name: /Books/ })).toHaveAttribute("href", "/books");
    await expect(places.getByRole("link", { name: /Trending/ })).toHaveAttribute("href", "/trends");
    await expect(places.getByRole("link", { name: /Creative Rooms/ })).toHaveAttribute("href", "/rooms");
    await expect(places.getByRole("link", { name: /Pulse/ })).toHaveAttribute("href", "/pulse");
    await expect(places.getByRole("link", { name: /My Testimonials/ })).toHaveAttribute("href", /\?tab=community#testimonials$/);

    // Nothing inside the rows: no Creations, communities, sparks or section lists on Home.
    await expect(page.getByRole("main").getByText(title)).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("link")).toHaveCount(10);
    for (const name of ["While you were away", "A little spark", "You could help", "My Communities", "My Testimonials", "From Pulse"]) await expect(page.getByRole("region", { name })).toHaveCount(0);

    // A row opens its page.
    await doors.getByRole("link", { name: /My Creations/ }).click();
    await expect(page).toHaveURL(/\/creations$/);
    await expect(page.getByRole("link", { name: new RegExp(title) }).first()).toBeVisible();
  });

  // Start small (owner, 8 Oct 2026; docs/ui-redesign/start-small.md): the next small step, read from what the creator has
  // actually done — catch, make, connect, collaborate — one at a time, never a checklist.
  test("start small: the line under the greeting invites one small thing, then the next", async ({ page, creator }) => {
    void creator;
    const tag = uid();
    // 1. Nothing yet: the line under the greeting invites one small thing; Quick note is the way in.
    await page.goto("/");
    await expect(page.getByText("Begin with one small thing — a line is enough.")).toBeVisible();

    // 2. Caught a note: the line moves on by itself, no reload. Home stays a menu; no card for the note.
    await page.getByRole("button", { name: "Quick note" }).click();
    const sheet = page.getByRole("dialog", { name: "Quick note" });
    await sheet.getByLabel("Quick note").fill(`Rain on the tin roof ${tag}\nThe sound arrives before the train.`);
    await expect(sheet.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    await sheet.getByRole("button", { name: "Close" }).click();
    await expect(page.getByText("Turn something you caught into a Creation.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Make something from your note" })).toHaveCount(0);
  });
});
