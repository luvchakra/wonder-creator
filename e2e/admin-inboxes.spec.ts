import { randomUUID } from "node:crypto";
import { PLATFORM_ADMIN_EMAIL, adminInsert, adminSelect, creatorIdOf, expect, newCreator, test, uid, type Page } from "./fixtures";

// Settings › Reports and Settings › Privacy requests (docs/moderation.md, docs/compliance/privacy.md).

const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const statusOf = async (id: string) => (await adminSelect<{ status: string }>("moderation_reports", `id=eq.${id}&select=status`))[0]!.status;

test("neither inbox is there for anyone but an administrator", async ({ page, creator, consoleGuard }) => {
  consoleGuard.allow(/404 \(Not Found\)/);
  const me = await creatorIdOf(creator.id);
  const [report, request] = [randomUUID(), randomUUID()];
  await adminInsert("moderation_reports", { id: report, reporter_creator_id: me, context_type: "profile", context_id: me, reason: "spam", details: "my own report" });
  await adminInsert("privacy_requests", { id: request, creator_id: me, kind: "access", details: "my own request" });
  await page.goto("/settings");
  await expect(page.getByRole("link", { name: "Creative Memory" })).toBeVisible();
  for (const [name, path, words] of [["Reports", "/settings/reports", "my own report"], ["Privacy requests", "/settings/privacy-requests", "my own request"]] as const) {
    await page.goto("/settings");
    await expect(page.getByRole("link", { name })).toHaveCount(0);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name })).toHaveCount(0);
    await expect(page.getByText(words)).toHaveCount(0);
  }
  expect((await page.request.patch(`/api/v1/admin/reports/${report}`, { data: { action: "dismiss" } })).status()).toBe(404);
  expect((await page.request.patch(`/api/v1/admin/privacy-requests/${request}`, { data: { status: "completed", response: "Done by me." } })).status()).toBe(404);
  expect(await statusOf(report)).toBe("open");
  expect(await adminSelect("privacy_requests", `id=eq.${request}&select=status`)).toEqual([{ status: "received" }]);
});

test("an administrator sees reports with the item, removes it, puts it back, and settles the rest", async ({ page, openContext }) => {
  test.setTimeout(120_000);
  const run = uid();
  const { page: writerPage } = await openContext("writer");
  const writer = await creatorIdOf((await newCreator(writerPage, { name: "Asha Rao" })).id);
  const { page: readerPage } = await openContext("reader");
  await newCreator(readerPage, { name: "Ravi Menon" });
  const [conversation, post] = [randomUUID(), randomUUID()];
  await adminInsert("open_conversations", { id: conversation, creator_id: writer, title: `<b>Rude</b> ${run}`, body: "w".repeat(300), intent: "discuss", visibility: "community" });
  await adminInsert("scrapbook_posts", { id: post, creator_id: writer, body: `Unkind post ${run}` });

  // Filed the way people file them. The reporter naming someone else as the writer changes nothing.
  const file = async (data: Record<string, unknown>) => expect((await readerPage.request.post("/api/v1/reports", { data })).status()).toBe(200);
  await file({ contextType: "open_conversation", contextId: conversation, reason: "harassment", details: `First ${run}` });
  await file({ contextType: "open_conversation", contextId: conversation, reason: "hate", details: `Second ${run}` });
  await file({ contextType: "scrapbook_post", contextId: post, reason: "spam", details: `Post ${run}` });
  await file({ contextType: "profile", contextId: writer, reason: "impersonation", details: `Person ${run}` });

  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  await page.goto("/settings");
  await page.getByRole("link", { name: /^Reports · \d+ waiting$/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  const item = (words: string) => page.getByRole("listitem").filter({ hasText: `${words} ${run}` });
  await expect(item("First")).toContainText(`<b>Rude</b> ${run}`);
  await expect(item("First")).toContainText("By Asha Rao · reported by Ravi Menon");
  await expect(item("Person")).toContainText("About Asha Rao");
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await noSidewaysScroll(page), `${width}px`).toBe(true);
  }

  // Removing asks first, hides it from others and settles both reports about it.
  const seen = async () => (await readerPage.request.get(`/api/v1/open-conversations/${conversation}`)).status();
  expect(await seen()).toBe(200);
  await item("First").getByRole("button", { name: "Remove the conversation" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); // the list is out of reach while it's open
  await expect(item("First")).toHaveCount(0);
  await expect(item("Second")).toHaveCount(0);
  expect(await seen()).toBe(404);

  await item("Post").getByRole("button", { name: "Remove the Scrapbook post" }).click();
  await expect(page.getByRole("dialog")).toContainText("This can’t be undone");
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); // the list is out of reach while it's open
  await expect(item("Post")).toHaveCount(0);
  expect(await adminSelect("scrapbook_posts", `id=eq.${post}`)).toEqual([]);
  await item("Person").getByRole("button", { name: "No action needed" }).click();
  await expect(item("Person")).toHaveCount(0);

  await page.getByRole("link", { name: "Dealt with", exact: true }).click();
  await expect(item("Post")).toContainText("isn’t there any more");
  await expect(item("Person")).toContainText("No action needed");
  await item("First").getByRole("button", { name: "Put it back" }).click();
  await expect(item("First").getByRole("button", { name: "Put it back" })).toHaveCount(0);
  expect(await seen()).toBe(200);

  const rows = await adminSelect<{ id: string; details: string; status: string }>("moderation_reports", `details=like.*${run}&select=id,details,status`);
  expect(Object.fromEntries(rows.map((r) => [r.details.split(" ")[0], r.status]))).toEqual({ First: "dismissed", Second: "dismissed", Post: "actioned", Person: "dismissed" });
  const audit = await adminSelect<{ action: string }>("audit_logs", `object_id=in.(${conversation},${post},${writer})&action=like.admin.*&select=action&order=id`);
  expect(audit.map((a) => a.action)).toEqual(["admin.report_remove", "admin.report_remove", "admin.report_dismiss", "admin.report_restore"]);

  // The API is as strict with an administrator.
  const patch = async (id: string, data: unknown) => (await page.request.patch(`/api/v1/admin/reports/${id}`, { data })).status();
  const settled = rows.find((r) => r.details.startsWith("Person"))!.id;
  for (const data of [{}, { action: "delete" }, { action: null }]) expect(await patch(settled, data)).toBe(422);
  expect(await patch(settled, { action: "remove" })).toBe(409);
  expect(await patch(settled, { action: "restore" })).toBe(422);
  expect(await patch(randomUUID(), { action: "dismiss" })).toBe(404);
  expect(await patch("nope", { action: "dismiss" })).toBe(404);
});

test("a privacy request reaches an administrator, and its answer reaches the person", async ({ page, openContext }) => {
  test.setTimeout(120_000);
  const run = uid();
  const { page: askerPage } = await openContext("asker");
  await newCreator(askerPage, { name: "Meera Iyer" });
  const filed = await askerPage.request.post("/api/v1/privacy/requests", { data: { kind: "correction", details: `<i>Fix</i> my name ${run}` } });
  expect(filed.status()).toBe(200);
  const id = ((await filed.json()) as { request: { id: string } }).request.id;

  await newCreator(page, { name: "Platform Admin", email: PLATFORM_ADMIN_EMAIL });
  await page.goto("/settings");
  await page.getByRole("link", { name: /^Privacy requests · \d+ waiting$/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy requests" })).toBeVisible();
  const item = page.getByRole("listitem").filter({ hasText: run });
  await expect(item).toContainText(`<i>Fix</i> my name ${run}`);
  await expect(item).toContainText("answer by");
  await item.getByRole("button", { name: "Mark in progress" }).click();
  await expect(item).toContainText("In progress");
  await item.getByRole("button", { name: "Answer" }).click();
  await item.getByRole("button", { name: "Send: done" }).click();
  await expect(item.getByRole("alert")).toBeVisible();
  await item.getByLabel("Your answer").fill(`Your name is corrected ${run}.`);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await noSidewaysScroll(page)).toBe(true);
  await item.getByRole("button", { name: "Send: done" }).click();
  await expect(item).toHaveCount(0);
  await page.getByRole("link", { name: "Answered", exact: true }).click();
  await expect(item).toContainText(`Your name is corrected ${run}.`);

  await askerPage.goto("/settings?section=privacy");
  const mine = askerPage.getByRole("list", { name: "Your privacy requests" });
  await expect(mine).toContainText("Completed");
  await expect(mine).toContainText(`Your name is corrected ${run}.`);
  // An answer is final.
  expect((await page.request.patch(`/api/v1/admin/privacy-requests/${id}`, { data: { status: "rejected", response: "Changed my mind" } })).status()).toBe(409);
  expect(await adminSelect("audit_logs", `object_id=eq.${id}&action=eq.admin.privacy_request&select=metadata&order=id`)).toEqual([{ metadata: { kind: "correction", to: "in_progress" } }, { metadata: { kind: "correction", to: "completed" } }]);
});
