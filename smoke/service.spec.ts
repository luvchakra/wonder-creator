import { expect, test } from "@playwright/test";

/** The parts behind the pages. Nothing here signs in, sends or saves. */
test("it is the version being released", async ({ request }) => {
  test.skip(!process.env.RELEASE_SHA, "No version to compare with.");
  const { version } = await (await request.get("/api/version")).json();
  expect(version).toBe(process.env.RELEASE_SHA!.slice(0, 12));
});

test("signed-in pages send a visitor to sign in", async ({ page }) => {
  for (const path of ["/help", "/admin"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in\?next=/);
  }
});

test("the API refuses a signed-out caller", async ({ request }) => {
  expect((await request.get("/api/v1/notifications")).status()).toBe(401);
});

test("a Creator Page nobody has is looked up and not found", async ({ request }) => {
  expect((await request.get("/p/nobody-has-this-handle-0")).status()).toBe(404);
});
