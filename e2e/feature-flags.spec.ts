import { PLATFORM_ADMIN_EMAIL, expect, newCreator, test } from "./fixtures";

// Platform admin › Feature flags (docs/feature-flags.md). The suite runs with every optional feature on, one test at a
// time; this one switches one off and back on.
test("an administrator switches a feature off for everyone, and on again with nothing lost", async ({ page, browser, consoleGuard }) => {
  consoleGuard.allow(/404/);
  const other = await (await browser.newContext()).newPage();
  await newCreator(other);
  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  await page.goto("/admin");
  await page.getByRole("link", { name: "Feature flags" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Feature flags" })).toBeVisible();
  const sw = page.getByRole("switch", { name: "DejaVu" });
  await expect(sw).toBeChecked();
  try {
    await sw.click();
    await expect(page.getByRole("status").filter({ hasText: "DejaVu is off for everyone." })).toBeAttached();
    await page.reload();
    await expect(sw).not.toBeChecked();

    await other.goto("/dejavu");
    await expect(other.getByRole("heading", { level: 1, name: "DejaVu" })).toHaveCount(0);
    expect((await other.request.get("/api/v1/dejavus")).status()).toBe(404);
    await other.goto("/help");
    await expect(other.locator("#dejavu")).toHaveCount(0);
    // Switching isn't something a creator can do, or even see.
    expect((await other.request.post("/api/v1/admin/features", { data: { name: "dejavu_enabled", enabled: true } })).status()).toBe(404);
  } finally {
    await page.request.post("/api/v1/admin/features", { data: { name: "dejavu_enabled", enabled: true } });
  }
  await other.goto("/help");
  await expect(other.locator("#dejavu")).toHaveCount(1);
  expect((await other.request.get("/api/v1/dejavus")).status()).toBe(200);
  expect((await page.request.post("/api/v1/admin/features", { data: { name: "community_enabled", enabled: false } })).status()).toBe(422);
  await other.context().close();
});

test("Give feedback can be switched off, while its inbox stays", async ({ page, consoleGuard }) => {
  consoleGuard.allow(/404/);
  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  const send = (enabled: boolean) => page.request.post("/api/v1/admin/features", { data: { name: "feedback_enabled", enabled } });
  const entry = page.getByRole("banner").getByRole("link", { name: /feedback/i });
  await expect(entry).toBeVisible();
  try {
    expect((await send(false)).status()).toBe(200);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Your account" })).toBeVisible();
    await expect(entry).toHaveCount(0);
    // Nor on a phone, where it sits on Home and in the account menu.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("main").getByRole("link", { name: /My captures/ })).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: /Give feedback/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Your account" }).click();
    await expect(page.getByRole("menuitem", { name: "Get help" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Give feedback" })).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 900 });
    // The page and the API are closed too, not just hidden.
    await page.goto("/feedback");
    await expect(page.getByRole("form", { name: "Give feedback" })).toHaveCount(0);
    expect((await page.request.post("/api/v1/feedback", { data: { clientId: crypto.randomUUID(), kind: "idea", message: "Sent while it is off" } })).status()).toBe(404);
    await page.goto("/admin/feedback");
    await expect(page.getByRole("heading", { level: 1, name: "Feedback inbox" })).toBeVisible();
  } finally {
    await send(true);
  }
  await page.goto("/");
  await expect(entry).toBeVisible();
});
