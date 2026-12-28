import { PLATFORM_ADMIN_EMAIL, PASSWORD, expect, newCreator, signInViaUi, test, uid, type Page } from "./fixtures";

// Platform admin › Sign-in and sign-up (docs/coming-soon.md). One test at a time, and both doors are opened again after.
test("closed to everyone, open to administrators, and open again", async ({ page, browser, consoleGuard }) => {
  consoleGuard.allow(/40[0-9]/);
  const fresh = async () => (await browser.newContext()).newPage();
  const member = await fresh();
  const them = await newCreator(member);
  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  await page.goto("/admin");
  await page.getByRole("link", { name: /Sign-in and sign-up/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sign-in and sign-up" })).toBeVisible();
  const [signIn, signUp] = ["Sign-in", "Sign-up"].map((n) => page.getByRole("switch", { name: `${n} open to everyone` }));
  const said = (words: string) => expect(page.getByRole("status").filter({ hasText: words })).toBeAttached();
  const shot = async (p: Page, name: string) => {
    if (process.env.DOOR_SHOTS) await p.screenshot({ path: `${process.env.DOOR_SHOTS}/${name}.png` });
  };
  try {
    // Sign-up alone.
    await signUp!.click();
    await said("Sign-up is closed.");
    const visitor = await fresh();
    await visitor.setViewportSize({ width: 390, height: 844 });
    await visitor.goto("/");
    await expect(visitor.getByRole("button", { name: "Start Creating · Coming soon" })).toHaveCount(2);
    await expect(visitor.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
    await visitor.goto("/sign-in");
    await expect(visitor.getByText("New accounts are coming soon.")).toBeVisible();

    // Both.
    await signIn!.click();
    await said("Sign-in is closed.");
    await shot(page, "admin");
    for (const path of ["/", "/about"]) {
      await visitor.goto(path);
      await expect(visitor.getByRole("banner").getByRole("button", { name: "Sign in · Coming soon" })).toBeDisabled();
      for (const b of await visitor.getByRole("button", { name: "Start Creating · Coming soon" }).all()) await expect(b).toBeDisabled();
      await expect(visitor.locator('a[href="/sign-in"]')).toHaveCount(0);
      expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await shot(visitor, path === "/" ? "landing-phone" : "about-phone");
    }
    await visitor.setViewportSize({ width: 1280, height: 860 });
    await visitor.goto("/");
    await shot(visitor, "landing-desktop");
    await visitor.setViewportSize({ width: 390, height: 844 });
    for (const [path, name] of [["/sign-up", "Create an account"], ["/sign-in", "Sign in"]] as const) {
      await visitor.goto(path);
      await expect(visitor.getByRole("heading", { level: 1, name: "Coming soon" })).toBeVisible();
      await expect(visitor.getByRole("button", { name, exact: true })).toBeDisabled();
      await expect(visitor.getByLabel("Password")).toHaveCount(0);
      await shot(visitor, path.slice(1));
    }

    // The waitlist: one address, once, whoever asks twice; the administrator sees it, takes it away or takes it off.
    const address = `e2e-wait-${uid()}@example.com`;
    await visitor.getByLabel("Your email").fill("not an address");
    await visitor.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(visitor.getByRole("alert").filter({ hasText: "valid email" })).toBeVisible();
    for (const path of ["/sign-up", "/"]) {
      await visitor.goto(path);
      await visitor.getByLabel("Your email").fill(path === "/" ? address : address.toUpperCase());
      await visitor.getByRole("button", { name: "Join the waitlist" }).click();
      await expect(visitor.getByRole("status").filter({ hasText: "You’re on the list." })).toBeVisible();
    }
    await shot(visitor, "waitlist-joined");
    for (const p of [visitor, member]) expect((await p.request.get("/api/v1/admin/waitlist")).status()).toBeGreaterThanOrEqual(401);
    await page.goto("/admin/waitlist");
    await expect(page.getByText(address)).toHaveCount(1);
    await shot(page, "admin-waitlist");
    expect(await (await page.request.get("/api/v1/admin/waitlist")).text()).toContain(`\n${address},`);
    await page.getByRole("button", { name: `Remove ${address}`, exact: true }).click();
    await page.getByRole("button", { name: `Yes, remove ${address}` }).click();
    await expect(page.getByText(address)).toHaveCount(0);
    await page.goto("/admin/sign-in");
    await visitor.goto("/sign-in");

    // The administrators' door lets nobody else through, right password or not.
    await visitor.getByRole("link", { name: "Administrator sign-in" }).last().click();
    await expect(visitor.getByRole("heading", { level: 1, name: "Administrator sign-in" })).toBeVisible();
    await shot(visitor, "admin-sign-in");
    const enter = async (email: string, password: string) => {
      await visitor.getByLabel("Email").fill(email);
      await visitor.getByLabel("Password").fill(password);
      await visitor.getByRole("button", { name: "Sign in", exact: true }).click();
    };
    await enter(them.email, PASSWORD);
    await expect(visitor.getByRole("alert").filter({ hasText: "Sign-in isn’t open yet" })).toBeVisible();
    await enter(them.email, "wrong-password-1");
    await expect(visitor.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
    await enter(PLATFORM_ADMIN_EMAIL, PASSWORD);
    await expect(visitor).toHaveURL(/\/$/);
    await visitor.goto("/admin/sign-in");
    await expect(visitor.getByRole("heading", { level: 1, name: "Sign-in and sign-up" })).toBeVisible();

    // Someone already in stays in, and can still confirm it's them.
    await member.goto("/settings?section=privacy");
    await expect(member).toHaveURL(/settings/);
    const change = (current: string) => member.request.post("/api/v1/account/password", { data: { current, next: `${PASSWORD}x` } });
    expect((await change("wrong-password-1")).ok()).toBe(false);
    expect((await change(PASSWORD)).status()).toBe(200);
    expect((await member.request.post("/api/v1/admin/doors", { data: { door: "sign_in", open: true } })).status()).toBe(404);

    // Coming back from Google without being an administrator.
    const back = await fresh();
    await back.goto(`/auth/callback?error=server_error&error_description=${encodeURIComponent("Coming soon. New accounts aren’t open yet.")}`);
    await expect(back).toHaveURL(/\/sign-in\?error=closed$/);
    await expect(back.getByRole("alert").filter({ hasText: "Sign-in isn’t open yet" })).toBeVisible();
    await back.context().close();
    await visitor.context().close();

    await signIn!.click();
    await said("Sign-in is open.");
    await signUp!.click();
    await said("Sign-up is open.");
  } finally {
    for (const door of ["sign_in", "sign_up"]) await page.request.post("/api/v1/admin/doors", { data: { door, open: true } });
  }
  const again = await fresh();
  await again.goto("/");
  await expect(again.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
  expect((await again.request.post("/api/v1/waitlist", { data: { email: "late@example.com" } })).status()).toBe(409);
  await signInViaUi(again, { email: them.email, password: `${PASSWORD}x` });
  await again.context().close();
  await member.context().close();
});
