import { PLATFORM_ADMIN_EMAIL, expect, newCreator, test } from "./fixtures";

// Platform admin and Settings are two pages with two permissions (docs/platform-admin.md).
const PAGES = [["features", "Feature flags"], ["connections", "Platform connections"], ["careers", "Careers"], ["reports", "Reports"], ["privacy-requests", "Privacy requests"], ["feedback", "Feedback / complaints inbox"], ["errors", "App errors"]] as const;
// Pages that were never in Settings, so have no old address.
const NEW_PAGES = [["branding", "Branding"], ["sign-in", "Sign-in and sign-up"], ["waitlist", "Waitlist"], ["invites", "Pilot invites"]] as const;

test("a creator has Settings and no way into Platform admin", async ({ page, creator, consoleGuard }) => {
  void creator;
  consoleGuard.allow(/404/);
  await page.goto("/settings?section=privacy");
  await expect(page.getByRole("link", { name: "Security & activity" })).toBeVisible();
  for (const [, name] of PAGES) await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  for (const words of ["Huddle voice & video", "Licence payments"]) await expect(page.getByText(words)).toHaveCount(0);
  await page.getByRole("button", { name: "Your account" }).click();
  await expect(page.getByRole("menuitem", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Platform admin" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Platform admin" })).toHaveCount(0);
  for (const [path, name] of PAGES) {
    for (const address of [`/admin/${path}`, `/settings/${path}`]) {
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1, name }), address).toHaveCount(0);
    }
  }
  for (const [path, name] of NEW_PAGES) {
    await page.goto(`/admin/${path}`);
    await expect(page.getByRole("heading", { level: 1, name }), path).toHaveCount(0);
  }
  for (const api of ["platform-connections", "branding"]) expect((await page.request.get(`/api/v1/admin/${api}`)).status(), api).toBe(404);
});

test("a visitor is sent to sign in", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("an administrator has both, apart, and old addresses still lead there", async ({ page }) => {
  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  await page.goto("/settings");
  for (const [, name] of PAGES) await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Your account" }).click();
  await page.getByRole("menuitem", { name: "Platform admin" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("list", { name: "What’s connected" })).toContainText("CreativeMind (AI)");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${width}px`).toBe(true);
  }
  await page.getByRole("link", { name: "Platform connections" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Platform connections" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Platform admin" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  for (const [path, name] of PAGES) {
    await page.goto(`/settings/${path}`);
    await expect(page).toHaveURL(new RegExp(`/admin/${path}$`));
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  }
  await page.goto("/settings/errors?show=fixed");
  await expect(page).toHaveURL(/\/admin\/errors\?show=fixed$/);
});

test("an administrator names the Grievance Officer, and clearing it names nobody again", async ({ page, browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  const shown = async (path: string) => {
    await visitor.goto(path);
    return visitor.locator("main").innerText();
  };
  const officer = "Example Person, grievances@example.com";
  const before = await shown("/legal/privacy");
  expect(before).toContain("Raise a grievance with us");
  expect(before).not.toContain("Our Grievance Officer");

  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  await page.goto("/admin");
  await page.getByRole("link", { name: "Legal details" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Legal details" })).toBeVisible();
  await page.getByLabel("Name and contact").fill(officer);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved. The pages show it now.")).toBeVisible();
  try {
    expect(await shown("/legal/privacy")).toContain(`Our Grievance Officer: ${officer}.`);
    expect(await shown("/contact")).toContain(`Grievance Officer: ${officer}.`);
    // A contact detail, not a change of terms: nobody is sent back to agree again.
    await page.goto("/admin/legal");
    await expect(page).toHaveURL(/\/admin\/legal$/);
  } finally {
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: "Clear" }).click();
    await expect(page.getByText("Cleared.")).toBeVisible();
  }
  expect(await shown("/legal/privacy")).not.toContain("Our Grievance Officer");
});
