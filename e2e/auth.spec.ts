import { accountMenu, expect, signInViaUi, test } from "./fixtures";

test.describe("authentication", () => {
  test("signed-out visitors are sent to sign in", async ({ page }) => {
    await page.goto("/materials");
    await expect(page).toHaveURL(/\/sign-in/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });

  test("wrong password shows a readable error", async ({ page, creator, consoleGuard }) => {
    // The rejected password grant is an expected 400 from Supabase Auth, logged by Chromium.
    consoleGuard.allow(/status of 400 .*\/auth\/v1\/token\?grant_type=password/);
    await accountMenu(page, "Sign out");
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.getByLabel("Email").fill(creator.email);
    await page.getByLabel("Password").fill("definitely-not-it");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("That email and password don't match. Try again.");
  });

  test("sign out, then sign back in", async ({ page, creator }) => {
    await accountMenu(page, "Sign out");
    await expect(page).toHaveURL(/\/sign-in$/);
    // The session is really gone: protected pages redirect.
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/sign-in/);

    await signInViaUi(page, creator, /^\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(creator.firstName);
    await expect(page.getByRole("button", { name: "Your account" })).toBeVisible();
  });

  // An email's button, opened signed out (26 Dec 2026).
  test("a link opened signed out leads there after signing in", async ({ page, creator }) => {
    await accountMenu(page, "Sign out");
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.goto("/settings?section=privacy");
    await expect(page).toHaveURL(/\/sign-in\?next=/);
    await page.getByLabel("Email").fill(creator.email);
    await page.getByLabel("Password").fill(creator.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/settings\?section=privacy$/);
  });

  // Signing in is a full load: the sign-in pages prefetch `/` as the signed-out landing page, and a route change over it
  // sometimes left a blank page (26 Dec 2026).
  test("signing in starts the app afresh, with nothing kept from the signed-out pages", async ({ page, creator }) => {
    await accountMenu(page, "Sign out");
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.evaluate(() => void ((window as unknown as { signedOut?: boolean }).signedOut = true));
    await signInViaUi(page, creator, /^\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(creator.firstName);
    expect(await page.evaluate(() => (window as unknown as { signedOut?: boolean }).signedOut)).toBeUndefined();
  });
});
