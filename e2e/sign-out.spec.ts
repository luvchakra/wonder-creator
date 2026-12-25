import { accountMenu, createAuthUser, expect, newCreator, PASSWORD, PLATFORM_ADMIN_EMAIL, signInViaUi, test, type Page } from "./fixtures";

/**
 * Signing out, from every place that offers it: the account menu, the notice ("Not now — sign out") and the two-step
 * code page ("Use a different account", in account-security.spec.ts). Each time the session must really be over, not
 * just the page changed (Kunal, 25 Dec 2026).
 */
const sessionCookies = async (page: Page) => (await page.context().cookies()).filter((c) => c.name.includes("auth-token"));

/** Over on this device, over for the API, over for pages, and over for a copy of the cookies that someone kept. */
async function expectSignedOut(page: Page, kept: Awaited<ReturnType<typeof sessionCookies>>) {
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(await sessionCookies(page)).toEqual([]);
  expect((await page.request.get("/api/v1/creators/me")).status()).toBe(401);
  for (const path of ["/settings", "/materials"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in/);
  }
  // The refresh token was revoked, so the copy can't be turned into a new session.
  const raw = kept.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })).map((c) => c.value).join("");
  const session = JSON.parse(Buffer.from(raw.replace(/^base64-/, ""), "base64url").toString()) as { refresh_token: string };
  const again = await fetch(`${process.env.E2E_SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: process.env.E2E_SUPABASE_SECRET_KEY!, "content-type": "application/json" },
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  });
  expect(again.status).toBe(400);
}

for (const [size, tag] of [["computer", ""], ["phone", " @mobile"]] as const) {
  test(`account menu on a ${size}: the session ends, and Back doesn't bring it back${tag}`, async ({ page, creator }) => {
    void creator;
    await page.goto("/settings");
    await page.goto("/materials");
    const kept = await sessionCookies(page);
    expect(kept.length).toBeGreaterThan(0);
    await accountMenu(page, "Sign out");
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/sign-in/);
    await page.goto("/sign-in");
    await expectSignedOut(page, kept);
  });
}

test("the account menu fits short screens: Sign out is in view and can be tapped", async ({ page, consoleGuard }) => {
  void consoleGuard;
  // The longest menu: a platform administrator has one more item.
  await newCreator(page, { email: PLATFORM_ADMIN_EMAIL });
  for (const [width, height] of [[740, 360], [320, 568], [390, 600]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/settings");
    await page.getByRole("button", { name: "Your account" }).click();
    await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeInViewport({ ratio: 1 });
    // The item just above isn't left hidden behind it either.
    await page.getByRole("menuitem", { name: "Give feedback" }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("menuitem", { name: "Give feedback" })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
  }
  await page.setViewportSize({ width: 740, height: 360 });
  await accountMenu(page, "Sign out");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("no connection: it says you're still signed in, and works on the next try", async ({ page, creator, consoleGuard }) => {
  void creator;
  consoleGuard.allow(/ERR_INTERNET_DISCONNECTED|ERR_FAILED/);
  await page.route("**/auth/sign-out", (r) => r.abort("internetdisconnected"));
  await accountMenu(page, "Sign out");
  await expect(page.getByRole("alert").filter({ hasText: "still signed in" })).toBeVisible();
  expect((await page.request.get("/api/v1/creators/me")).status()).toBe(200);
  await page.unroute("**/auth/sign-out");
  await accountMenu(page, "Sign out");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("the notice: Not now — sign out ends the session", async ({ page, consoleGuard }) => {
  void consoleGuard;
  const user = await createAuthUser("Not Yet");
  await signInViaUi(page, { email: user.email, password: PASSWORD }, /^\/consent$/);
  const kept = await sessionCookies(page);
  await page.getByRole("button", { name: /sign out/ }).click();
  await expectSignedOut(page, kept);
});
