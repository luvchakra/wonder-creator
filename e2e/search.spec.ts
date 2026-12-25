import { expect, saveNote, test, uid } from "./fixtures";

test.describe("Unified search", () => {
  test.beforeEach(({ creator }) => void creator);

  test("search across material and collections, filter by tab, tag and date, and ask CreativeMind about the results", async ({ page }) => {
    const word = `zephyr${uid()}`;
    const tagged = `${word} tide pools at dawn`;
    const plain = `${word} market lanterns`;
    const taggedId = await saveNote(page, tagged);
    await saveNote(page, plain);
    const tag = `coast${uid()}`.slice(0, 20);
    expect((await page.request.patch(`/api/v1/materials/${taggedId}`, { data: { tags: [tag] } })).ok()).toBe(true);
    expect((await page.request.post("/api/v1/collections", { data: { name: `${word} moodboard` } })).ok()).toBe(true);

    // Inline navbar search leads to the full results page.
    await page.getByRole("button", { name: "Search your creativity" }).click();
    await page.getByRole("search", { name: "Search" }).getByRole("textbox", { name: "Search" }).fill(word);
    await page.getByRole("link", { name: "See all results and filters" }).click();
    await expect(page).toHaveURL(new RegExp(`/explore\\?q=${word}`));

    const material = page.getByRole("region", { name: "Your material" });
    await expect(material.getByRole("link").filter({ hasText: "tide pools" })).toBeVisible();
    await expect(material.getByRole("link").filter({ hasText: "market lanterns" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Collections" }).getByRole("link", { name: new RegExp(`${word} moodboard`) })).toBeVisible();

    // Tabs keep the query; a tab shows only its entity.
    await page.getByRole("navigation", { name: "Search in" }).getByRole("link", { name: "Collections" }).click();
    await expect(page).toHaveURL(new RegExp(`type=collections`));
    await expect(page.getByLabel("Search", { exact: true })).toHaveValue(word);
    await expect(page.getByRole("region", { name: "Your material" })).toHaveCount(0);
    await page.getByRole("navigation", { name: "Search in" }).getByRole("link", { name: "Material" }).click();
    await expect(page).toHaveURL(/type=material/);

    // A tag narrows to tagged material; the filter survives a new query and a reload.
    // Filters stay folded away until asked for, and open while one is in force.
    await page.getByText("Filters", { exact: true }).click();
    await page.getByRole("navigation", { name: "Tags" }).getByRole("link", { name: `#${tag}` }).click();
    await expect(page).toHaveURL(/tag=/);
    await expect(material.getByRole("link").filter({ hasText: "tide pools" })).toBeVisible();
    await expect(material.getByRole("link").filter({ hasText: "market lanterns" })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("navigation", { name: "Tags" }).getByRole("link", { name: `#${tag}` })).toHaveAttribute("aria-current", "true");
    await page.getByRole("navigation", { name: "Tags" }).getByRole("link", { name: `#${tag}` }).click();
    await expect(page).not.toHaveURL(/tag=/);

    // Date filter: everything here is from today.
    await page.getByText("Filters", { exact: true }).click();
    await page.getByRole("navigation", { name: "When" }).getByRole("link", { name: "Past day" }).click();
    await expect(page).toHaveURL(/when=day/);
    await expect(material.getByRole("link").filter({ hasText: "market lanterns" })).toBeVisible();

    // Ask CreatorBrain about the result set: CreatorTalk opens with those pieces attached.
    await page.getByRole("link", { name: "Ask CreativeMind about these" }).click();
    await expect(page).toHaveURL(/\/create\?materials=/);
    const talk = page.getByRole("region", { name: "meTalk" });
    await expect(talk.getByText(tagged)).toBeVisible();
    await expect(talk.getByText(plain)).toBeVisible();
  });

  test("an empty search explains itself and nothing is searched", async ({ page }) => {
    await page.goto("/explore");
    await expect(page.getByRole("heading", { name: "Search your creative world" })).toBeVisible();
    await page.goto(`/explore?q=${uid()}nothing`);
    await expect(page.getByRole("heading", { name: /Nothing found for/ })).toBeVisible();
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(page).toHaveURL(/\/explore\?q=/);
  });
});

test.describe("inline navbar search", () => {
  test.beforeEach(({ creator }) => void creator);

  test("opens in the navbar, not a dialog; Escape closes it and returns focus; Enter goes to full search", async ({ page }) => {
    await page.goto("/");
    const trigger = page.getByRole("button", { name: "Search your creativity" });
    await trigger.click();
    const search = page.getByRole("banner").getByRole("search", { name: "Search" });
    await expect(search.getByRole("textbox", { name: "Search" })).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(search).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await search.getByRole("textbox", { name: "Search" }).fill("lanterns");
    await expect(search.getByRole("region", { name: "Search results" })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/explore\?q=lanterns$/);
    await expect(search).toHaveCount(0);
  });
});
