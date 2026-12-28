import { adminInsert, adminPatch, adminRpc, adminSelect, creatorIdOf, expect, test, uid } from "./fixtures";

/** Trend Kit (docs/trend-kit.md): the search is free and stops; scripts are a separate step. The offline model writes them here. */
const trend = (n: number) => ({ platform: "youtube", id: `video${n}abc`, url: `https://www.youtube.com/shorts/video${n}abc`, title: `Tea in ${n}0 seconds`, channel: "Chai", format: "short", views: 1000 * n, durationS: 10 * n, publishedAt: null, thumbnailUrl: null, tags: [], description: "" });

test.describe("Teasers & videos, from what's trending", () => {
  test("shows the trends, writes scripts only when asked, and gives the captions without another step", async ({ page, creator }) => {
    const creatorId = await creatorIdOf(creator.id);
    const topic = `Morning tea ${uid()}`;
    await adminInsert("trend_runs", [{ creator_id: creatorId, topic, status: "found", source_status: { youtube: "ok", instagram: "not_connected" }, trends: [trend(1), trend(2)] }]);

    // The old address leads to the way in on Teasers & videos.
    await page.goto("/trends");
    await expect(page).toHaveURL(/\/video-books\?start=trending$/);
    await expect(page.getByRole("radio", { name: /From what’s trending/ })).toBeChecked();
    await expect(page.getByText(/Finding trends is free/)).toBeVisible();
    await page.getByRole("link", { name: new RegExp(topic) }).click();
    await expect(page.getByRole("heading", { name: topic })).toBeVisible();
    await expect(page.getByRole("link", { name: /Tea in 10 seconds/ })).toBeVisible();
    // Only YouTube was searched, and the list says so rather than leaving Instagram to be waited for.
    await expect(page.getByText("These are from YouTube only. Instagram isn't searched.")).toBeVisible();
    expect(await adminSelect("trend_outputs", `creator_id=eq.${creatorId}&select=id`)).toEqual([]);

    // The practice model is free, and the page says so rather than calling it paid.
    const write = page.getByRole("button", { name: "Write scripts", exact: true });
    await expect(write).toHaveAccessibleDescription(/costs nothing/);
    await write.click();
    await expect(page.getByText("Your scripts are ready")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("article")).toHaveCount(4);
    await expect(page.getByRole("button", { name: "Copy caption" })).toHaveCount(3);
    await expect(page.getByRole("button", { name: /Make/ })).toHaveCount(0); // nothing else is connected to make

    // A script becomes the story of a reference book: filled in, and nothing made until the creator says so.
    const title = (await page.getByRole("article").first().getByRole("heading", { level: 2 }).textContent())!.trim();
    await page.getByRole("link", { name: /^Plan it as a reference book/ }).first().click();
    await expect(page).toHaveURL(/\/video-books\?script=/);
    await expect(page.getByLabel("Title")).toHaveValue(title);
    await expect(page.getByLabel("The story")).toHaveValue(/Scene 1: /);
    await expect(page.getByRole("radio", { name: /^Reel or Short/ })).toBeChecked();
    expect(await adminSelect("video_books", `creator_id=eq.${creatorId}&select=id`)).toEqual([]);
    await page.getByRole("button", { name: "Make my reference book" }).click();
    await expect(page).toHaveURL(/\/video-books\/[0-9a-f-]{36}$/);

    // Books and topics are in one list.
    await page.goto("/video-books");
    await expect(page.getByRole("list", { name: "Your teasers and videos" }).getByRole("link")).toHaveCount(2);
  });

  test("says the scripts are paid, what they cost and who is billed, before anything is pressed", async ({ page, creator }) => {
    const creatorId = await creatorIdOf(creator.id);
    // A made-up key: this test only reads the page and never presses the button, so no provider is called.
    await adminRpc("byok_store", { p_creator: creatorId, p_provider: "anthropic", p_secret: "e2e-not-a-real-key", p_hint: "0000", p_status: "valid", p_models: [] });
    await adminInsert("trend_runs", [{ creator_id: creatorId, topic: "Morning tea", status: "found", source_status: { youtube: "ok" }, trends: [1, 2, 3, 4, 5].map(trend) }]);
    const [run] = await adminSelect<{ id: string }>("trend_runs", `creator_id=eq.${creatorId}&select=id`);
    await page.goto(`/trends/${run!.id}`);
    await expect(page.getByText("Paid step", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Write scripts (paid)" })).toHaveAccessibleDescription(/your own Anthropic AI key.*US\$0\.10 to US\$0\.50.*Anthropic bills you/);
  });

  test("offers the scripts again after a failed try, without a new search", async ({ page, creator }) => {
    const creatorId = await creatorIdOf(creator.id);
    const topic = `Street food ${uid()}`;
    await adminInsert("trend_runs", [{ creator_id: creatorId, topic, status: "failed", error_code: "scripts_failed", trends: [trend(1)] }]);
    const [run] = await adminSelect<{ id: string }>("trend_runs", `creator_id=eq.${creatorId}&select=id`);
    await page.goto(`/trends/${run!.id}`);
    await expect(page.getByText("The scripts weren't written")).toBeVisible();
    await expect(page.getByRole("button", { name: "Write scripts", exact: true })).toBeVisible();

    // A topic nothing was found for has nothing to write from.
    await adminPatch("trend_runs", `id=eq.${run!.id}`, { error_code: "no_trends", trends: [] });
    await page.reload();
    await expect(page.getByText("This didn't finish")).toBeVisible();
    await expect(page.getByRole("button", { name: /Write scripts/ })).toHaveCount(0);
  });

  test("marks YouTube's results as YouTube's, and says so once their details are 30 days old", async ({ page, creator }) => {
    const creatorId = await creatorIdOf(creator.id);
    const topic = `Pottery ${uid()}`;
    await adminInsert("trend_runs", [{ creator_id: creatorId, topic, status: "found", source_status: { youtube: "ok" }, youtube_found_at: new Date().toISOString(), trends: [trend(1), trend(2)] }]);
    const [run] = await adminSelect<{ id: string }>("trend_runs", `creator_id=eq.${creatorId}&select=id`);
    await page.goto(`/trends/${run!.id}`);
    const result = page.getByRole("link", { name: /Tea in 10 seconds/ });
    await expect(result).toContainText("YouTube Short");
    await expect(result.locator("img")).not.toHaveJSProperty("naturalHeight", 0);

    await adminPatch("trend_runs", `id=eq.${run!.id}`, { youtube_found_at: new Date(Date.now() - 31 * 86_400_000).toISOString() });
    await page.reload();
    await expect(page.getByText("These video details were removed")).toBeVisible();
    await expect(page.getByRole("link", { name: /Tea in/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Search again" })).toHaveAttribute("href", "/video-books?start=trending");
  });

  test("a saved YouTube video that can't be checked opens on YouTube instead of playing here", async ({ page, creator }) => {
    const creatorId = await creatorIdOf(creator.id);
    await adminInsert("provenance_records", [{ creator_id: creatorId, origin: "youtube" }]);
    const [prov] = await adminSelect<{ id: string }>("provenance_records", `creator_id=eq.${creatorId}&origin=eq.youtube&select=id`);
    await adminInsert("creative_materials", [{ creator_id: creatorId, provenance_id: prov!.id, security_status: "clean", type: "url", title: "Throwing a bowl", source_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", metadata: { youtubeId: "dQw4w9WgXcQ" }, processing_state: "ready" }]);
    const [m] = await adminSelect<{ id: string }>("creative_materials", `creator_id=eq.${creatorId}&title=eq.Throwing%20a%20bowl&select=id`);
    await page.goto(`/materials/${m!.id}`);
    await expect(page.getByRole("link", { name: /Watch on YouTube/ })).toHaveAttribute("href", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await expect(page.locator("iframe")).toHaveCount(0);
  });
});
