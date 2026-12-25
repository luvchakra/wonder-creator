import { expect, pngBytes, seedNotes, test } from "./fixtures";

test.describe("Personal Sources", () => {
  test("connect your notes, sync on your terms, review a group and bring in only what you choose", async ({ page, creator }) => {
    await seedNotes(creator.id, [
      { title: "Café ideas", text: "Loved the quiet corners at Vohuman. The streets felt unusually quiet.", place: "Pune", daysAgo: 2 },
      { title: "Sketches from Pune", text: "People, light, architecture —", place: "Pune", daysAgo: 2 },
      { title: "Lighthouse", text: "What if the lighthouse kept every name it ever saw,", daysAgo: 120 },
    ]);
    // Home is a menu of plain rows (owner, 12 Dec 2026): sources live in Me, never as a card on Home.
    await page.goto("/");
    await expect(page.getByRole("region", { name: "From your world" })).toHaveCount(0);
    await page.goto("/sources");
    await expect(page.getByRole("heading", { name: "Connect your world" })).toBeVisible();

    // Mail and calendar aren't offered until Google is set up here (docs/personal-sources.md). Notes connect directly and sync at once.
    const list = page.getByRole("list", { name: "Your sources" });
    await expect(list.getByRole("listitem").filter({ hasText: /Gmail|Calendar/ })).toHaveCount(0);
    await list.getByRole("listitem").filter({ hasText: "Notes" }).getByRole("button", { name: "Connect" }).click();
    const pune = page.getByRole("link", { name: /in Pune/ });
    await expect(pune).toBeVisible({ timeout: 30_000 });
    await expect(list.getByRole("listitem").filter({ hasText: "Notes" })).toContainText("Last synced");
    await expect(page.getByRole("link", { name: /An unfinished thought/ })).toBeVisible();

    // A repeated Sync is safe and the page stays usable.
    await page.getByRole("button", { name: "Sync now" }).click();
    await expect(page.getByRole("button", { name: "Sync now" })).toBeVisible({ timeout: 30_000 });

    // Review: only the chosen item comes in.
    await pune.click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/in Pune$/);
    await expect(page.getByText("“Loved the quiet corners at Vohuman.”")).toBeVisible();
    await page.locator("label").filter({ hasText: "Sketches from Pune" }).click();
    await expect(page.getByRole("checkbox", { name: /Sketches from Pune/ })).not.toBeChecked();
    await page.getByRole("button", { name: "Add selected to Materials · 1 item" }).click();
    await expect(page).toHaveURL(/\/materials\?tab=ideas/);

    // Home stays a menu: the next thing from your world waits in Sources, not on a Home card.
    await page.goto("/");
    await expect(page.getByRole("region", { name: "From your world" })).toHaveCount(0);
    await page.goto("/sources");
    await page.getByRole("link", { name: /An unfinished thought/ }).click();
    await page.getByRole("button", { name: "Not this one" }).click();
    await expect(page).toHaveURL(/\/sources$/);
    await expect(page.getByRole("link", { name: /An unfinished thought/ })).toHaveCount(0);
  });

  test("disconnecting deletes what was discovered and keeps the creator's Materials", async ({ page, creator }) => {
    await seedNotes(creator.id, [{ title: "Station", text: "Platform 3 at dawn, again.", place: "Mumbai", daysAgo: 1 }, { title: "Station 2", text: "Chai and trains.", place: "Mumbai", daysAgo: 1 }]);
    await page.goto("/sources");
    await page.getByRole("list", { name: "Your sources" }).getByRole("listitem").filter({ hasText: "Notes" }).getByRole("button", { name: "Connect" }).click();
    await expect(page.getByRole("link", { name: /in Mumbai/ })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("link", { name: "Manage Notes" }).click();
    await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible();
    await page.getByRole("button", { name: "Disconnect Notes" }).click();
    await page.getByRole("dialog", { name: "Disconnect Notes?" }).getByRole("button", { name: "Disconnect" }).click();
    await expect(page).toHaveURL(/\/sources$/);
    await expect(page.getByRole("link", { name: /in Mumbai/ })).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Your sources" }).getByRole("listitem").filter({ hasText: "Notes" })).toContainText("Not connected");
    const mats = await (await page.request.get("/api/v1/materials?filter=notes")).json();
    expect(JSON.stringify(mats)).toContain("Platform 3 at dawn");
  });

  test("photos: only the ones you choose, as tiny previews; originals come in only when you bring them in", async ({ page, creator }) => {
    void creator;
    await page.goto("/sources");
    const photos = page.getByRole("list", { name: "Your sources" }).getByRole("listitem").filter({ hasText: "Photos" });
    await expect(photos).toContainText("Only the photos you choose");
    const uploads: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().includes("/api/v1/send")) uploads.push(r.url());
    });
    // Four different photos (different sizes, so different fingerprints), all from today.
    await page.getByLabel("Choose photos").setInputFiles([12, 14, 16, 18].map((n) => ({ name: `IMG_${n}.png`, mimeType: "image/png", buffer: pngBytes(n) })));
    await expect(page.getByRole("status").filter({ hasText: "Looked at 4 photos." })).toBeVisible({ timeout: 30_000 });
    expect(uploads).toEqual([]);
    await page.getByRole("link", { name: /A day you kept in photos/ }).click();
    const grid = page.getByRole("checkbox", { name: /^Photo/ });
    await expect(grid).toHaveCount(4);
    await grid.first().locator("..").click();
    await expect(grid.first()).not.toBeChecked();
    await page.getByRole("button", { name: "Add selected to Materials · 3 items" }).click();
    await expect(page).toHaveURL(/\/materials\?tab=ideas/, { timeout: 30_000 });
    // Only the three chosen originals were uploaded.
    expect(uploads).toHaveLength(3);
  });

  test("a photo too big for one request still comes in, whole", async ({ page, creator }) => {
    void creator;
    // The live host refuses bodies over 4.5 MB.
    await page.route("**/api/v1/send", (r) => ((r.request().postDataBuffer()?.byteLength ?? 0) > 4_500_000 ? r.fulfill({ status: 413, body: "Request Entity Too Large" }) : r.continue()));
    // Real pictures; what follows a PNG's last chunk is ignored, so padding makes the first one phone-sized.
    const big = Buffer.concat([pngBytes(20), Buffer.alloc(12 * 1024 * 1024)]);
    await page.goto("/sources");
    await page.getByLabel("Choose photos").setInputFiles([big, pngBytes(22), pngBytes(24), pngBytes(26)].map((buffer, n) => ({ name: `IMG_${n}.png`, mimeType: "image/png", buffer })));
    await expect(page.getByRole("status").filter({ hasText: "Looked at 4 photos." })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("link", { name: /A day you kept in photos/ }).click();
    await page.getByRole("button", { name: "Add selected to Materials · 4 items" }).click();
    await expect(page).toHaveURL(/\/materials\?tab=ideas/, { timeout: 30_000 });
    const { items } = (await (await page.request.get("/api/v1/send")).json()) as { items: unknown[] };
    expect(items).toHaveLength(4);
  });

  test("search your world, and look further back only when asked", async ({ page, creator }) => {
    await seedNotes(creator.id, [
      { title: "Howrah at sunrise", text: "Railway bridge and the river in Kolkata.", daysAgo: 600 },
      { title: "Recent", text: "A new idea about trains.", daysAgo: 1 },
    ]);
    await page.goto("/sources");
    await page.getByRole("list", { name: "Your sources" }).getByRole("listitem").filter({ hasText: "Notes" }).getByRole("button", { name: "Connect" }).click();
    await expect(page.getByRole("list", { name: "Your sources" }).getByRole("listitem").filter({ hasText: "Notes" })).toContainText("Last synced", { timeout: 30_000 });
    await page.getByRole("link", { name: "Search your world" }).click();
    await page.getByRole("searchbox", { name: "Search your world" }).fill("Kolkata");
    await expect(page.getByRole("status").filter({ hasText: "Nothing found yet." })).toBeVisible();
    await page.getByRole("button", { name: "Look further back" }).click();
    await expect(page.getByRole("status").filter({ hasText: "1 thing found" })).toBeVisible({ timeout: 30_000 });
    // Nothing is chosen for the creator.
    await expect(page.getByRole("button", { name: /^Add selected to Materials$/ })).toBeDisabled();
    await page.locator("label").filter({ hasText: "Howrah at sunrise" }).click();
    await page.getByRole("button", { name: "Add selected to Materials · 1 item" }).click();
    await expect(page).toHaveURL(/\/materials\?tab=ideas/);
  });
});
