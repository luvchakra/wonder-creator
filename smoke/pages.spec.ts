import { expect, test } from "@playwright/test";

/** The pages a visitor opens first. Read only: these run against the live site. */
for (const path of ["/", "/sign-in", "/about", "/contact", "/legal/privacy", "/legal/terms"])
  test(`${path} opens, with a heading and no script error`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1, h2").first()).toBeVisible();
    expect(errors).toEqual([]);
  });
