import { PLATFORM_ADMIN_EMAIL, expect, newCreator, test } from "./fixtures";

// Platform admin › Feature flags (docs/feature-flags.md). The suite runs with every optional feature on, one test at a
// time; this one switches one off and back on.
test("a feature can be on for administrators only, off for everyone, and on again with nothing lost", async ({ page, browser, consoleGuard }) => {
  consoleGuard.allow(/404/);
  const other = await (await browser.newContext()).newPage();
  await newCreator(other);
  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  await page.goto("/admin");
  await page.getByRole("link", { name: "Feature flags" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Feature flags" })).toBeVisible();
  const [admins, users] = ["admins", "users"].map((a) => page.getByRole("switch", { name: `DejaVu for ${a}` }));
  await expect(admins!).toBeChecked();
  await expect(users!).toBeChecked();
  const works = async (p: typeof page, on: boolean) => {
    await p.goto("/dejavu");
    await expect(p.getByRole("heading", { level: 1, name: "DejaVu" })).toHaveCount(on ? 1 : 0);
    expect((await p.request.get("/api/v1/dejavus")).status()).toBe(on ? 200 : 404);
    await p.goto("/help");
    await expect(p.locator("#dejavu")).toHaveCount(on ? 1 : 0);
  };
  const said = (words: string) => expect(page.getByRole("status").filter({ hasText: words })).toBeAttached();
  try {
    // On for administrators only: it's all there for them, and nothing of it for anyone else.
    await users!.click();
    await said("DejaVu is off for users.");
    await page.reload();
    await expect(admins!).toBeChecked();
    await expect(users!).not.toBeChecked();
    await works(page, true);
    await works(other, false);
    // Signed out, it isn't there either; and switching isn't something a creator can do, or even see.
    const visitor = await (await browser.newContext()).newPage();
    expect((await visitor.request.get("/api/v1/dejavus")).status()).toBe(404);
    await visitor.context().close();
    expect((await other.request.post("/api/v1/admin/features", { data: { name: "dejavu_enabled", audience: "users", enabled: true } })).status()).toBe(404);

    // On for users only, then off for both.
    await page.goto("/admin/features");
    await users!.click();
    await said("DejaVu is on for users.");
    await admins!.click();
    await said("DejaVu is off for admins.");
    await works(page, false);
    await works(other, true);
  } finally {
    for (const audience of ["admins", "users"]) await page.request.post("/api/v1/admin/features", { data: { name: "dejavu_enabled", audience, enabled: true } });
  }
  await works(page, true);
  expect((await page.request.post("/api/v1/admin/features", { data: { name: "community_enabled", audience: "users", enabled: false } })).status()).toBe(422);
  await other.context().close();
});

test("Feedback / complaints can be switched off, while its inbox stays", async ({ page, consoleGuard }) => {
  consoleGuard.allow(/404/);
  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  const send = (enabled: boolean) => page.request.post("/api/v1/admin/features", { data: { name: "feedback_enabled", audience: "admins", enabled } });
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
    await expect(page.getByRole("main").getByRole("link", { name: /Feedback \/ complaints/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Your account" }).click();
    await expect(page.getByRole("menuitem", { name: "Get help" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Feedback / complaints" })).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 900 });
    // The page and the API are closed too, not just hidden.
    await page.goto("/feedback");
    await expect(page.getByRole("form", { name: "Feedback / complaints" })).toHaveCount(0);
    expect((await page.request.post("/api/v1/feedback", { data: { clientId: crypto.randomUUID(), kind: "idea", message: "Sent while it is off" } })).status()).toBe(404);
    await page.goto("/admin/feedback");
    await expect(page.getByRole("heading", { level: 1, name: "Feedback / complaints inbox" })).toBeVisible();
  } finally {
    await send(true);
  }
  await page.goto("/");
  await expect(entry).toBeVisible();
});
