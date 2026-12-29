import { randomUUID } from "node:crypto";
import { PLATFORM_ADMIN_EMAIL, accountMenu, expect, feedbackRows, newCreator, test, uid, type Page } from "./fixtures";
import { FREE_AFTER, FREE_TITLE, freePeriodOn } from "../apps/web/src/lib/free-period";

// Feedback on Wonder Creator (docs/feedback.md): sent from the top bar (or Home and the account menu on a phone), read and answered in the administrators' inbox.

const API = "/api/v1/feedback";
const body = (over: Record<string, unknown> = {}) => ({ clientId: randomUUID(), kind: "idea", message: "Let me pin a Creation to Home.", ...over });
const words = (page: Page) => page.getByLabel("Your feedback or complaint");
const send = (page: Page) => page.getByRole("button", { name: "Send", exact: true });
const pick = (page: Page, kind: string) => page.getByText(kind, { exact: true }).click();
const thanks = (page: Page) => page.getByText("Thank you. We have it.");
const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe("Giving feedback", () => {
  test("from the top bar: say what it's about, send, and see it kept", async ({ page, creator }) => {
    await page.goto("/books?tab=secret");
    await page.getByRole("banner").getByRole("link", { name: "Feedback / complaints" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Feedback / complaints" })).toBeVisible();
    await expect(page.getByText("the page you came from: /books", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: "What you’ve sent" })).toHaveCount(0);

    // Nothing leaves until there's something to send, and each gap is named and focused.
    let posts = 0;
    page.on("request", (r) => void (r.url().endsWith(API) && posts++));
    await send(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "Choose what it’s about." })).toBeVisible();
    await pick(page, "An issue");
    await expect(page.getByRole("radio", { name: "An issue" })).toBeChecked();
    for (const nothing of ["", "      ", "ab\n\n\n\n\ncd"]) {
      await words(page).fill(nothing);
      await send(page).click();
      await expect(page.getByRole("alert").filter({ hasText: "Say a little more" })).toBeVisible();
      await expect(words(page)).toBeFocused();
      await expect(words(page)).toHaveAttribute("aria-invalid", "true");
    }
    expect(posts).toBe(0);

    // Markup is only ever words, and one endless word doesn't push the page sideways.
    const message = `<img src=x onerror="document.title='owned'"> **bold** ${"w".repeat(300)}`;
    await words(page).fill(message);
    await send(page).dblclick();
    await expect(thanks(page)).toBeFocused();
    expect(posts).toBe(1);
    const sent = page.getByRole("region", { name: "What you’ve sent" });
    await expect(sent.getByRole("listitem")).toHaveCount(1);
    await expect(sent.getByText('onerror="document.title', { exact: false })).toBeVisible();
    await expect(sent.getByText("Received")).toBeVisible();
    await page.setViewportSize({ width: 360, height: 800 });
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await page.title()).not.toContain("owned");
    expect(await feedbackRows(creator.id)).toMatchObject([{ kind: "issue", message, page: "/books", status: "received" }]);

    // Another one starts empty; the first is still there after a reload.
    await page.getByRole("button", { name: "Send something else" }).click();
    await expect(words(page)).toHaveValue("");
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
    await page.reload();
    await expect(sent.getByRole("listitem")).toHaveCount(1);
  });

  test("a complaint is kept as one", async ({ page, creator }) => {
    await page.goto("/feedback");
    await pick(page, "A complaint");
    await expect(words(page)).toHaveAttribute("placeholder", /put it right/);
    await words(page).fill("Nobody answered my message.");
    await send(page).click();
    await expect(thanks(page)).toBeFocused();
    await expect(page.getByRole("region", { name: "What you’ve sent" }).getByRole("listitem")).toContainText("A complaint");
    expect(await feedbackRows(creator.id)).toMatchObject([{ kind: "complaint", message: "Nobody answered my message.", status: "received" }]);
  });

  test("when sending fails the words stay, and trying again lands once", async ({ page, creator, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource/); // the failures this test makes
    await page.goto("/feedback");
    await pick(page, "An idea");
    await words(page).fill("Let me sort my shelf.");
    const failed = async () => {
      await send(page).click();
      await expect(page.getByRole("form", { name: "Feedback / complaints" }).getByRole("alert")).toBeVisible();
      await expect(words(page)).toHaveValue("Let me sort my shelf.");
      await expect(send(page)).toBeEnabled();
      await expect(thanks(page)).toHaveCount(0);
    };
    await page.route(`**${API}`, (r) => r.fulfill({ status: 500, body: "<html>not json</html>" }));
    await failed();
    await page.unroute(`**${API}`);
    await page.context().setOffline(true);
    await failed();
    await page.context().setOffline(false);
    // The worst one: it was saved, but the answer never came back.
    await page.route(`**${API}`, async (r) => {
      await r.fetch();
      await r.abort();
    });
    await failed();
    expect(await feedbackRows(creator.id)).toHaveLength(1);
    await page.unroute(`**${API}`);
    await send(page).click();
    await expect(thanks(page)).toBeVisible();
    expect(await feedbackRows(creator.id)).toHaveLength(1);
  });

  test("signed out part way: it leads to signing in and claims nothing was sent", async ({ page, creator, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource/);
    await page.goto("/feedback");
    await pick(page, "A comment");
    await words(page).fill("I was signed out while writing this.");
    await page.context().clearCookies();
    await send(page).click();
    await expect(page).toHaveURL(/\/sign-in\?next=%2Ffeedback$/);
    await expect(thanks(page)).toHaveCount(0);
    expect(await feedbackRows(creator.id)).toEqual([]);
  });

  test("a made-up page in the address is ignored, and a visitor signs in first", async ({ page, creator: _creator, openContext }) => {
    for (const from of ["//evil.example", "https://evil.example", "javascript:alert(1)", "/feedback", "%00", "/a%20b", "/x&from=/y"]) {
      await page.goto(`/feedback?from=${from}`);
      await expect(words(page)).toBeVisible();
      await expect(page.getByText("the page you came from", { exact: false })).toHaveCount(0);
    }
    const { page: visitor } = await openContext("visitor");
    await visitor.goto("/feedback");
    await expect(visitor).toHaveURL(/\/sign-in(\?|$)/);
  });
});

test.describe("Finding Feedback / complaints", () => {
  const inBar = (page: Page) => page.getByRole("banner").getByRole("link", { name: "Feedback / complaints" });
  const onHome = (page: Page) => page.getByRole("main").getByRole("link", { name: /Feedback \/ complaints/ });
  const inMenu = (page: Page) => page.getByRole("menuitem", { name: "Feedback / complaints" });

  test("one way in at each width: the top bar, or Home and the account menu on a phone", async ({ page, creator }) => {
    void creator;
    for (const width of [768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await expect(inBar(page)).toBeInViewport({ ratio: 1 });
      await expect(onHome(page)).toHaveCount(0);
      expect(await noSidewaysScroll(page)).toBe(true);
      // Still fits with the search field open.
      await page.getByRole("banner").getByRole("button", { name: /search/i }).first().click();
      await expect(page.getByRole("button", { name: "Your account" })).toBeInViewport({ ratio: 1 });
      expect(await noSidewaysScroll(page)).toBe(true);
      await page.keyboard.press("Escape");
    }
    await page.getByRole("button", { name: "Your account" }).click();
    await expect(page.getByRole("menuitem", { name: "Get help" })).toBeVisible();
    await expect(inMenu(page)).toHaveCount(0);
    await page.keyboard.press("Escape");

    for (const width of [320, 390, 640]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await expect(onHome(page)).toBeInViewport({ ratio: 1 });
      await expect(inBar(page)).toHaveCount(0);
      expect(await noSidewaysScroll(page)).toBe(true);
    }
    await onHome(page).click();
    await expect(page.getByText("the page you came from: /", { exact: false })).toBeVisible();
    // Away from Home, the account menu has it, with the page they were on.
    await page.goto("/scrapbook");
    await accountMenu(page, "Feedback / complaints");
    await expect(page.getByText("the page you came from: /scrapbook", { exact: false })).toBeVisible();
  });
});

test.describe("Free until 31 March 2027", () => {
  const shown = () => (freePeriodOn() ? 1 : 0);
  const note = (page: Page) => page.getByText(`${FREE_TITLE} ${FREE_AFTER}`, { exact: false });

  test("one line in the landing page's footer, and under the sign-up form", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("contentinfo").getByText(FREE_TITLE, { exact: false })).toHaveCount(shown());
    await expect(note(page)).toHaveCount(shown());
    await page.goto("/sign-up");
    await expect(page.getByRole("button", { name: /Let's begin/ })).toBeVisible();
    await expect(note(page)).toHaveCount(shown());
  });

  test("the last thing on Home at every width, never in the middle", async ({ page, creator }) => {
    void creator;
    test.skip(!freePeriodOn(), "the free period is over");
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await expect(note(page)).toHaveCount(1);
      expect(await note(page).evaluate((el) => el.parentElement?.id === "home" && !el.nextElementSibling)).toBe(true);
      expect(await noSidewaysScroll(page)).toBe(true);
    }
  });
});

test.describe("The feedback API", () => {
  test("refuses what isn't feedback, saves nothing, and never answers with internals", async ({ page, creator }) => {
    const refused: Array<[unknown, number]> = [
      [{}, 422], [[], 422], ["null", 422], ["{not json", 422],
      [body({ kind: "bug" }), 422], [body({ kind: ["idea"] }), 422],
      [body({ message: "\u200b".repeat(50) }), 422], [body({ message: "\u0000".repeat(50) }), 422], [body({ message: "x".repeat(4001) }), 422], [body({ message: { a: 1 } }), 422],
      [body({ clientId: "1" }), 422], [body({ clientId: undefined }), 422],
      [body({ message: "x".repeat(50_000) }), 413],
    ];
    for (const [data, status] of refused) {
      const r = await page.request.post(API, { headers: { "content-type": "application/json" }, data: typeof data === "string" ? data : JSON.stringify(data) });
      const text = await r.text();
      expect(r.status(), `${JSON.stringify(data).slice(0, 60)} → ${text}`).toBe(status);
      expect(text).not.toMatch(/app_feedback|postgres|supabase|at .*\.(ts|js):/i);
    }
    expect((await page.request.post(API, { headers: { origin: "https://evil.example" }, data: body() })).status()).toBe(403);
    expect((await page.request.get(API)).status()).toBe(405);
    expect((await page.request.delete(API)).status()).toBe(405);
    expect(await feedbackRows(creator.id)).toEqual([]);
  });

  test("ignores what isn't the sender's to say, and saves odd text safely", async ({ page, creator, openContext }) => {
    const other = await newCreator((await openContext("other")).page);
    const r = await page.request.post(API, { data: body({ message: "Nul\u0000l and a lone \ud800 half, 'quoted'; drop table app_feedback;--", status: "done", creatorId: other.id, creator_id: other.id, page: "https://evil.example" }) });
    expect(r.status()).toBe(200);
    expect(await feedbackRows(creator.id)).toMatchObject([{ message: "Null and a lone  half, 'quoted'; drop table app_feedback;--", status: "received", page: null }]);
    expect(await feedbackRows(other.id)).toEqual([]);
  });

  test("eight sends of one piece at once save one; the same id from someone else is theirs", async ({ page, creator, openContext }) => {
    const b = body();
    const all = await Promise.all(Array.from({ length: 8 }, () => page.request.post(API, { data: b })));
    expect(all.map((r) => r.status())).toEqual(Array(8).fill(200));
    const ids = await Promise.all(all.map(async (r) => ((await r.json()) as { feedback: { id: string } }).feedback.id));
    expect(new Set(ids).size).toBe(1);
    expect(await feedbackRows(creator.id)).toHaveLength(1);

    const { page: p2 } = await openContext("other");
    const other = await newCreator(p2);
    const theirs = (await (await p2.request.post(API, { data: { ...b, message: "My own words" } })).json()) as { feedback: { id: string; message: string } };
    expect(theirs.feedback).toMatchObject({ message: "My own words" });
    expect(theirs.feedback.id).not.toBe(ids[0]);
    expect(await feedbackRows(other.id)).toHaveLength(1);
    await p2.goto("/feedback");
    await expect(p2.getByText("My own words")).toBeVisible();
    await expect(p2.getByText("Let me pin a Creation to Home.")).toHaveCount(0);
  });

  test("a flood is slowed down", async ({ page, creator }) => {
    const all = await Promise.all(Array.from({ length: 45 }, () => page.request.post(API, { data: body() })));
    const statuses = all.map((r) => r.status());
    expect(statuses.filter((s) => s !== 200 && s !== 429)).toEqual([]);
    expect(statuses).toContain(429);
    expect((await feedbackRows(creator.id)).length).toBeLessThanOrEqual(20);
  });

  test("a visitor can't send or answer", async ({ request }) => {
    expect((await request.post(API, { data: body() })).status()).toBe(401);
    expect((await request.patch(`/api/v1/admin/feedback/${randomUUID()}`, { data: { status: "done" } })).status()).toBe(401);
  });
});

test.describe("The feedback inbox", () => {
  test("is not there for anyone but an administrator", async ({ page, creator, consoleGuard }) => {
    consoleGuard.allow(/404 \(Not Found\)/);
    await feedbackRows(creator.id, [{ client_id: randomUUID(), kind: "issue", message: "Mine, still received" }]);
    const [mine] = await feedbackRows(creator.id);
    await page.goto("/settings");
    await expect(page.getByRole("link", { name: "Creative Memory" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Feedback / complaints inbox" })).toHaveCount(0);
    await page.goto("/admin/feedback?status=received");
    await expect(page.getByRole("heading", { name: "Feedback / complaints inbox" })).toHaveCount(0);
    await expect(page.getByText("Mine, still received")).toHaveCount(0);
    // Not even for their own.
    expect((await page.request.patch(`/api/v1/admin/feedback/${mine!.id}`, { data: { status: "done" } })).status()).toBe(404);
    expect((await feedbackRows(creator.id))[0]!.status).toBe("received");
  });

  test("an administrator reads it, filters it, pages it and says where it stands; the writer sees that", async ({ page, openContext, consoleGuard }) => {
    test.setTimeout(120_000);
    const { page: writerPage } = await openContext("writer");
    const writer = await newCreator(writerPage, { name: "Asha Rao" });
    // Newest of all and a millisecond apart, with words of this run's own: rows from an earlier run can't get in between.
    const run = uid();
    const newest = Date.now() + 60_000;
    const at = (i: number) => new Date(newest - i).toISOString();
    await feedbackRows(writer.id, [
      ...Array.from({ length: 34 }, (_, i) => ({ client_id: randomUUID(), kind: "comment", message: `${run} comment ${i}.`, created_at: at(i + 1), page: null })),
      { client_id: randomUUID(), kind: "issue", message: `<b>Upload</b> ${run} stops`, created_at: at(0), page: "/materials" },
    ]);
    const issue = (await feedbackRows(writer.id))[0]!;

    await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
    await page.goto("/admin");
    await page.getByRole("link", { name: "Feedback / complaints inbox" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Feedback / complaints inbox" })).toBeVisible();
    const item = page.getByRole("listitem").filter({ hasText: `${run} stops` });
    await expect(item).toContainText(`<b>Upload</b> ${run} stops`);
    await expect(item).toContainText("from /materials");
    await expect(item.getByRole("link", { name: "Asha Rao" })).toHaveAttribute("href", `/creators/${writer.handle}`);

    // Older: everything once, nothing twice.
    await expect(page.getByText(`${run} comment 28.`)).toBeVisible();
    await expect(page.getByText(`${run} comment 29.`)).toHaveCount(0);
    await page.getByRole("link", { name: "Older", exact: true }).click();
    await expect(page.getByText(`${run} comment 29.`)).toBeVisible();
    await expect(page.getByText(`${run} comment 28.`)).toHaveCount(0);

    // Filters; and an address that makes no sense shows everything rather than breaking.
    await page.getByRole("navigation", { name: "About" }).getByRole("link", { name: "An issue" }).click();
    await expect(item).toBeVisible();
    await expect(page.getByText(`${run} comment`, { exact: false })).toHaveCount(0);
    await page.goto(`/admin/feedback?kind=x'--&status=nope&before=2026-01-01,or(id.not.is.null)&kind=issue`);
    await expect(item).toBeVisible();
    await expect(page.getByText(`${run} comment 0.`)).toBeVisible();

    // A status that can't be saved goes back and says so.
    const status = item.getByLabel("Status of Asha Rao’s feedback");
    consoleGuard.allow(/500 \(Internal Server Error\)/);
    await page.route("**/api/v1/admin/feedback/*", (r) => r.fulfill({ status: 500, json: { error: { code: "internal", message: "It couldn't be saved." } } }));
    await status.selectOption("done");
    await expect(item.getByRole("alert")).toHaveText("It couldn't be saved.");
    await expect(status).toHaveValue("received");
    await page.unroute("**/api/v1/admin/feedback/*");
    const saved = page.waitForResponse((r) => r.url().endsWith(issue.id) && r.request().method() === "PATCH");
    await status.selectOption("planned");
    expect((await saved).status()).toBe(200);
    await page.reload();
    await expect(status).toHaveValue("planned");

    // The API is as strict with an administrator.
    const patch = async (id: string, data: unknown) => (await page.request.patch(`/api/v1/admin/feedback/${id}`, { data })).status();
    for (const data of [{}, { status: "deleted" }, { status: null }, { status: ["done"] }]) expect(await patch(issue.id, data)).toBe(422);
    expect(await patch("not-a-uuid", { status: "done" })).toBe(404);
    expect(await patch(randomUUID(), { status: "done" })).toBe(404);
    expect((await feedbackRows(writer.id)).filter((r) => r.status !== "received")).toMatchObject([{ id: issue.id, status: "planned" }]);

    await writerPage.goto("/feedback");
    await expect(writerPage.getByRole("listitem").filter({ hasText: `${run} stops` })).toContainText("Planned");
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await noSidewaysScroll(page), `${width}px`).toBe(true);
    }
  });
});
