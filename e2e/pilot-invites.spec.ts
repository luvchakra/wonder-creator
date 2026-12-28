import { PASSWORD, PLATFORM_ADMIN_EMAIL, expect, newCreator, test, uid, type Page } from "./fixtures";

// Platform admin › Pilot invites (docs/coming-soon.md › Pilot users), with both doors closed. They are opened again after.
test("an invite lets one person in, and back in later; a full or switched-off link lets nobody", async ({ page, browser, consoleGuard }) => {
  consoleGuard.allow(/4[02][0-9]/);
  const fresh = async () => {
    const p = await (await browser.newContext()).newPage();
    await p.setViewportSize({ width: 390, height: 844 });
    return p;
  };
  const shot = async (p: Page, name: string) => {
    if (process.env.DOOR_SHOTS) await p.screenshot({ path: `${process.env.DOOR_SHOTS}/${name}.png` });
  };
  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  const door = async (open: boolean) => {
    for (const d of ["sign_in", "sign_up"]) expect((await page.request.post("/api/v1/admin/doors", { data: { door: d, open } })).ok()).toBe(true);
  };
  const [group, email] = [`Pilots ${uid()}`, `e2e-pilot-${uid()}@example.com`];
  try {
    await door(false);
    await page.goto("/admin");
    await page.getByRole("link", { name: /Pilot invites/ }).click();
    await page.getByRole("button", { name: "Create link" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Say who it’s for." })).toBeVisible();
    await page.getByLabel("Who it’s for").fill(group);
    await page.getByLabel("Most people (optional)").fill("1");
    await page.getByLabel("Last day (optional)").fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Create link" }).click();
    const row = page.getByRole("list", { name: "Links" }).getByRole("listitem").filter({ hasText: group });
    await expect(row).toContainText("0 of 1 places used · until");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await row.getByRole("button", { name: `Copy link for ${group}` }).click();
    await expect(page.getByRole("status").filter({ hasText: "copied" })).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).pathname).toMatch(/^\/invite\/[\w-]{22,}$/);

    // The pilot user signs up as anyone would.
    const pilot = await fresh();
    await pilot.goto(link);
    await expect(pilot.getByRole("heading", { level: 1, name: "You’re invited" })).toBeVisible();
    await shot(pilot, "invite");
    await pilot.getByLabel("Your name").fill("Pia Pilot");
    await pilot.getByLabel("Email").fill(email);
    await pilot.getByLabel("Password").fill(PASSWORD);
    await pilot.getByRole("checkbox").check();
    await pilot.getByRole("button", { name: /Let's begin/ }).click();
    await expect(pilot).toHaveURL(/\/onboarding$/);
    await pilot.context().close();

    // One place, one person: the next one is told, and the auth server isn't open to them either.
    const next = await fresh();
    await next.goto(link);
    await expect(next.getByText("Everyone this invite was for has joined.")).toBeVisible();
    const token = link.split("/").pop()!;
    expect((await next.request.post("/api/v1/invites", { data: { token, email: "other@example.com" } })).status()).toBe(409);

    // Later, from the sign-in page.
    await next.goto("/sign-in");
    await next.getByRole("link", { name: "Pilot sign-in" }).click();
    await expect(next.getByRole("heading", { level: 1, name: "Pilot sign-in" })).toBeVisible();
    await next.getByLabel("Email").fill(email);
    await next.getByLabel("Password").fill(PASSWORD);
    await next.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(next).toHaveURL(/\/onboarding$/);
    for (const [method, data] of [["post", { name: "x", maxPeople: null, endsAt: null }], ["delete", { email }]] as const) expect((await next.request[method]("/api/v1/admin/invites", { data })).status()).toBe(404);

    // The administrator sees them, takes them off, and switches the link off.
    await page.reload();
    const person = page.getByRole("list", { name: "Pilot users" }).getByRole("listitem").filter({ hasText: email });
    await expect(person).toContainText(`Joined · ${group}`);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${width}px`).toBe(true);
      await shot(page, `invites-${width}`);
    }
    await person.getByRole("button", { name: `Remove ${email}`, exact: true }).click();
    await person.getByRole("button", { name: `Yes, remove ${email}` }).click();
    await expect(person).toHaveCount(0);
    await row.getByRole("switch").click();
    await expect(page.getByRole("status").filter({ hasText: `The link for ${group} is off.` })).toBeVisible();
    await next.goto(link);
    await expect(next.getByText("This invite link doesn’t work any more.")).toBeVisible();
    await next.context().close();
  } finally {
    await door(true);
  }
});
