import { PLATFORM_ADMIN_EMAIL, expect, newCreator, test } from "./fixtures";

// Platform admin › Platform connections › Email › Send test email (docs/books.md). The local stack has no mailbox, so nothing is sent.

test.describe("Test email", () => {
  test("is not there for anyone but an administrator", async ({ page, creator, consoleGuard }) => {
    void creator;
    consoleGuard.allow(/404/);
    await page.goto("/settings");
    const r = await page.request.post("/api/v1/admin/platform-connections/test-email", { data: { to: "someone@example.com" } });
    expect(r.status()).toBe(404);
  });

  test("an administrator is told when there is no mailbox to send from", async ({ page, consoleGuard }) => {
    consoleGuard.allow(/422/); // the value that can't be saved
    await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/admin/connections");
    await expect(page.getByLabel("Send a test email to")).toHaveValue(PLATFORM_ADMIN_EMAIL);
    await page.getByRole("button", { name: "Send test email" }).click();
    await expect(page.getByText("no mailbox is connected yet", { exact: false })).toBeVisible();
    // Typed but not saved: the button says it saves first, and a value that can't be saved stops there.
    await page.getByLabel("Mail server").fill("https://smtp.example.com");
    await page.getByRole("button", { name: "Save and send test" }).click();
    await expect(page.getByText("couldn't be saved", { exact: false })).toBeVisible();
    await expect(page.getByText("Use the mail server's name", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
});
