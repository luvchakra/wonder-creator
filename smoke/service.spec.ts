import { closed, expect, test } from "./fixtures";

/** The parts behind the pages. Nothing here signs in, sends or saves. */
test("it is the version being released", async ({ request }) => {
  test.skip(!process.env.RELEASE_SHA, "No version to compare with.");
  const { version } = await (await request.get("/api/version")).json();
  expect(version).toBe(process.env.RELEASE_SHA!.slice(0, 12));
});

test("signed-in pages send a visitor to sign in", async ({ request }) => {
  for (const path of ["/help", "/admin"]) {
    const res = await request.get(path);
    expect(res.status()).toBe(307);
    expect(res.headers().location).toMatch(/\/sign-in\?next=/);
  }
});

test("everyone else still meets Vercel's sign-in at the private address", async () => {
  test.skip(!closed, "This address is public.");
  const res = await fetch(`${process.env.SMOKE_URL}/api/version`, { redirect: "manual" });
  expect([302, 401]).toContain(res.status);
});

test("the API refuses a signed-out caller", async ({ request }) => {
  expect((await request.get("/api/v1/notifications")).status()).toBe(401);
});

test("a Creator Page nobody has is looked up and not found", async ({ request }) => {
  expect((await request.get("/p/nobody-has-this-handle-0")).status()).toBe(404);
});
