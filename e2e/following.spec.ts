import { creatorIdOf, expect, newCreator, test, uid } from "./fixtures";

// Following on the Profile. (Home's "From Pulse" glance was retired when Home became a menu of plain rows, owner 12 Dec 2026.)
test.describe("Following", () => {
  test("followers and following on the Profile, with lists that open from the counts", async ({ page, creator, openContext }) => {
    const tag = uid();
    const { page: kim } = await openContext("kim");
    const k = await newCreator(kim, { name: `Kim ${tag}` });
    const kimId = await creatorIdOf(k.id);
    expect((await kim.request.post(`/api/v1/creators/${await creatorIdOf(creator.id)}/follow`, { data: { on: true } })).ok()).toBe(true);

    await page.goto(`/creators/${creator.handle}`);
    const counts = page.getByLabel("Followers and following");
    await expect(counts).toContainText("1 follower");
    await expect(counts).toContainText("0 following");
    await counts.getByRole("link", { name: /follower/ }).click();
    await expect(page).toHaveURL(new RegExp(`/creators/${creator.handle}/followers$`));
    const list = page.getByRole("list", { name: "Followers" });
    await expect(list).toContainText(`Kim ${tag}`);
    // Follow back from the list; my Following count follows.
    await list.getByRole("button", { name: `Follow Kim ${tag}` }).click();
    await expect(list.getByRole("button", { name: `Unfollow Kim ${tag}` })).toHaveAttribute("aria-pressed", "true");
    await page.goto(`/creators/${creator.handle}`);
    await expect(page.getByLabel("Followers and following")).toContainText("1 following");

    // On Kim's profile I see that Kim follows me.
    await page.goto(`/creators/${k.handle}`);
    await expect(page.getByLabel("Followers and following")).toContainText("Follows you");
    expect(kimId).toBeTruthy();
  });
});
