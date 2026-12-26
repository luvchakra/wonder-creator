import type { Page } from "@playwright/test";
import { adminSelect, createAuthUser, creatorIdOf, expect, signInViaUi, signUpViaUi, test, uid, unconfirmedSignUp } from "./fixtures";

/** docs/member-sources.md (CREATOR-84): where a new member came from, saved once and never in the way of joining. */
const TAGGED = "/?utm_source=youtube&utm_medium=video&utm_campaign=ww-p1";
const YT = { source: "youtube", medium: "video", campaign: "ww-p1", landing: "home" };
const KEY = "wonder-join-source";

const kept = (page: Page) => page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) ?? "null") as unknown, KEY);
const saved = async (userId: string) => (await adminSelect("member_sources", `creator_id=eq.${await creatorIdOf(userId)}&select=source,medium,campaign,landing`))[0] ?? null;
const myId = async (page: Page) => {
  const all = await page.context().cookies();
  const raw = all.filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => c.value).join("");
  const session = JSON.parse(raw.startsWith("base64-") ? Buffer.from(raw.slice(7), "base64url").toString() : decodeURIComponent(raw)) as { user: { id: string } };
  return session.user.id;
};

test.describe("where new members come from", () => {
  test("the first page of a visit is kept in the tab alone, and later pages don't change it", async ({ page }) => {
    await page.goto(TAGGED);
    await expect.poll(() => kept(page)).toEqual(YT);
    await page.goto("/about?utm_source=reddit");
    await expect(page.getByRole("main")).toBeVisible();
    expect(await kept(page)).toEqual(YT);
    expect((await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join()).not.toContain("youtube");
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("youtube");
  });

  test("a search page and a typed address are told apart; bad tags are dropped", async ({ openContext }) => {
    for (const [i, [path, referer, want]] of (
      [
        ["/", "https://www.google.com/", { source: "google", medium: "", campaign: "", landing: "home" }],
        ["/about", undefined, { source: "direct", medium: "", campaign: "", landing: "about" }],
        [`/?utm_source=YouTube&utm_medium=a%20b&utm_campaign=${"a".repeat(100)}`, undefined, { source: "direct", medium: "", campaign: "", landing: "home" }],
        ["/?utm_source=ig&utm_medium=social&utm_content=link_in_bio", undefined, { source: "instagram", medium: "profile", campaign: "bio", landing: "home" }],
        ["/rooms/00000000-0000-4000-8000-000000000000?utm_source=youtube", undefined, { source: "share", medium: "member", campaign: "room", landing: "sign-in" }],
      ] as const
    ).entries()) {
      const { page } = await openContext(`visit ${i}`);
      await page.goto(path, { referer });
      await expect.poll(() => kept(page)).toEqual(want);
    }
  });

  test("an email sign-up carries it, and nothing stays behind", async ({ page }) => {
    await page.goto(TAGGED);
    await expect.poll(() => kept(page)).toEqual(YT);
    await signUpViaUi(page, "Tagged Tara");
    expect(await saved(await myId(page))).toEqual(YT);
    expect(await kept(page)).toBeNull();
  });

  test("a sign-up confirmed in another browser keeps its own source", async ({ openContext }) => {
    const email = `e2e-${uid()}@example.com`;
    const link = await unconfirmedSignUp(email, { display_name: "Phone Person", join_source: YT });
    const phone = (await openContext("phone")).page;
    await phone.goto(`/auth/confirm?token_hash=${link.tokenHash}&type=signup`, { referer: "https://mail.google.com/" });
    expect(await kept(phone)).toBeNull();
    await phone.getByRole("button", { name: "Confirm my email" }).click();
    await phone.waitForURL((u) => /^\/(onboarding|consent)$/.test(u.pathname));
    expect(await saved(await myId(phone))).toEqual(YT);
    // In a browser that has joined, the session cookie holds none of it.
    expect(Buffer.from((await phone.context().cookies()).map((c) => c.value.replace(/^base64-/, "")).join(""), "base64url").toString()).not.toContain("youtube");
  });

  // Google itself can't run in tests: a first sign-in in the same tab, to an account with no record, is what follows it.
  test("a first sign-in sends what the tab kept, once; a later link changes nothing", async ({ page }) => {
    const person = await createAuthUser("Google Gauri");
    await page.goto(TAGGED);
    await expect.poll(() => kept(page)).toEqual(YT);
    await signInViaUi(page, person, /^\/(onboarding|consent)?$/);
    // Nothing is saved until they have read and agreed to the notice that says so.
    if (new URL(page.url()).pathname === "/consent") {
      expect(await saved(person.id)).toBeNull();
      await page.getByRole("checkbox", { name: /18 or older/ }).check();
      await page.getByRole("button", { name: /agree|continue/i }).click();
      await page.waitForURL("**/onboarding");
    }
    await expect.poll(() => saved(person.id)).toEqual(YT);
    await expect.poll(() => kept(page)).toBeNull();

    await page.context().clearCookies();
    await page.goto("/?utm_source=reddit");
    await expect.poll(() => kept(page)).toMatchObject({ source: "reddit" });
    const sent = page.waitForResponse((r) => r.url().endsWith("/api/v1/account/source"));
    await signInViaUi(page, person, /^\/onboarding$/);
    expect((await sent).status()).toBe(200);
    expect(await saved(person.id)).toEqual(YT);
  });

  test("joining works while saving it doesn't", async ({ page, consoleGuard }) => {
    consoleGuard.allow(/account\/source/);
    await page.route("**/api/v1/account/source", (r) => r.abort());
    const person = await createAuthUser("Patient Priya");
    await page.goto(TAGGED);
    await expect.poll(() => kept(page)).toEqual(YT);
    await signInViaUi(page, person, /^\/(onboarding|consent)?$/);
    expect(await saved(person.id)).toBeNull();
  });
});
