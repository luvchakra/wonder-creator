import { randomUUID } from "node:crypto";
import { PLATFORM_ADMIN_EMAIL, appErrorRow, expect, newCreator, test } from "./fixtures";

// App errors (docs/app-errors.md): what broke, for platform administrators only.

test.describe("App errors", () => {
  test("is not there for anyone but an administrator", async ({ page, creator, consoleGuard }) => {
    void creator;
    consoleGuard.allow(/404/);
    await page.goto("/settings");
    await expect(page.getByRole("link", { name: "App errors" })).toHaveCount(0);
    await page.goto("/settings/errors");
    await expect(page.getByRole("heading", { name: "App errors" })).toHaveCount(0);
    expect((await page.request.patch(`/api/v1/admin/errors/${randomUUID()}`)).status()).toBe(404);
    expect((await page.request.post("/api/v1/admin/errors/test")).status()).toBe(404);
  });

  test("an administrator sees what broke and marks it fixed", async ({ page }) => {
    const route = `/api/v1/${randomUUID().slice(0, 8)}/${"long".repeat(20)}`;
    await appErrorRow({ fingerprint: randomUUID(), event: "api.unhandled", route, detail: "Cannot read properties of undefined (reading 'map')", seen: 3 });
    await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/settings");
    await page.getByRole("link", { name: "App errors" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "App errors" })).toBeVisible();
    await expect(page.getByText("no mailbox is connected", { exact: false })).toBeVisible();
    const item = page.getByRole("listitem").filter({ hasText: route });
    await expect(item).toContainText("Something a creator did failed");
    await expect(item).toContainText("3 times");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await item.getByRole("button", { name: /^Mark fixed/ }).click();
    await expect(item).toHaveCount(0);
    await page.getByRole("link", { name: "Fixed", exact: true }).click();
    await expect(page.getByRole("listitem").filter({ hasText: route })).toBeVisible();
  });
});
