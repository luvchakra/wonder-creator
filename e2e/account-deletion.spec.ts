import { adminSelect, creatorIdOf, expect, newCreator, newCreatorWithoutPassword, plantStepUpCode, pngBytes, storedMediaNames, test, uid } from "./fixtures";

// Deleting an account (docs/security.md): spaces other people are in are handed over or deleted, as the owner chooses,
// and someone without a password confirms with an emailed code. The local app has no mailbox, so nothing is sent.

test.describe("Deleting an account", () => {
  test("the owner of a Community chooses who takes it over; its members keep it", async ({ page, browser, consoleGuard }) => {
    consoleGuard.allow(/\/api\/v1\/account\/delete/); // asked for the password, on purpose
    const owner = await newCreator(page, { name: "Leaving Lena" });
    const title = `Tide Poets ${uid()}`;
    const made = await page.request.post("/api/v1/communities", { data: { title, about: "For people who write by the sea.", privacy: "public" } });
    expect(made.ok(), await made.text()).toBe(true);
    const id = ((await made.json()) as { id: string }).id;

    const other = await browser.newContext();
    const member = await other.newPage();
    const mira = await newCreator(member, { name: "Staying Mira" });
    expect((await member.request.post(`/api/v1/communities/${id}/join`)).ok()).toBe(true);

    // The server refuses to go ahead without a choice, before it looks at the password.
    const undecided = await page.request.post("/api/v1/account/delete", { data: { password: owner.password, confirm: "DELETE" } });
    expect(undecided.status()).toBe(409);
    expect(await undecided.text()).toContain(title);

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/settings?section=privacy");
    await page.getByRole("button", { name: "Delete my account" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete your account" });
    const remove = dialog.getByRole("button", { name: "Delete permanently" });
    await dialog.getByLabel('Type "DELETE" to confirm').fill("DELETE");
    await expect(remove).toBeDisabled();
    await dialog.getByLabel(title).selectOption({ label: `Staying Mira @${mira.handle}` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await remove.click();
    const confirm = page.getByRole("dialog", { name: "Confirm it's you" });
    await confirm.getByLabel("Password").fill("not-my-password-1");
    await confirm.getByRole("button", { name: "Confirm" }).click();
    await expect(confirm.getByText("That password isn't right.")).toBeVisible();
    await confirm.getByLabel("Password").fill(owner.password);
    await confirm.getByRole("button", { name: "Confirm" }).click();
    await page.waitForURL("**/sign-up");

    await member.goto(`/communities/${id}`);
    await expect(member.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const bell = (await (await member.request.get("/api/v1/notifications")).json()) as { notifications: Array<{ title: string }> };
    expect(bell.notifications.map((n) => n.title)).toContain(`“${title}” is yours now`);
    await other.close();
  });

  test("someone without a password is never asked for one: a code, or an honest answer when none can be sent", async ({ page, consoleGuard }) => {
    consoleGuard.allow(/\/api\/v1\/account\/(delete|password)/); // no mailbox here, on purpose
    const me = await newCreatorWithoutPassword(page, "Google Gita");
    await page.goto("/settings?section=privacy");
    const security = page.getByRole("region", { name: "Sign-in & security" });
    await security.getByRole("button", { name: "Set a password" }).click();
    await expect(security.getByLabel("Current password")).toHaveCount(0);
    await page.getByRole("button", { name: "Delete my account" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete your account" });
    await dialog.getByLabel('Type "DELETE" to confirm').fill("DELETE");
    await dialog.getByRole("button", { name: "Delete permanently" }).click();
    await expect(dialog.getByText("We can't email you a code right now", { exact: false })).toBeVisible();

    await plantStepUpCode(me.id, "delete your account", "246810");
    const attempt = (password: string) => page.request.post("/api/v1/account/delete", { data: { password, confirm: "DELETE" } });
    expect((await attempt("111111")).status()).toBe(403);
    expect((await attempt("246810")).status()).toBe(200);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Delete my account" })).toHaveCount(0);
    expect((await page.request.get("/api/v1/creators/me")).status()).toBe(401);
  });

  test("every file goes with the account, and a Community it handed over keeps its picture", async ({ page, browser }) => {
    const owner = await newCreator(page, { name: "Filed Fay" });
    const creatorId = await creatorIdOf(owner.id);
    const made = await page.request.post("/api/v1/communities", { data: { title: `Lantern Club ${uid()}`, about: "", privacy: "public" } });
    const id = ((await made.json()) as { id: string }).id;
    const up = await page.request.post(`/api/v1/communities/${id}/avatar`, { multipart: { file: { name: "lantern.png", mimeType: "image/png", buffer: pngBytes(64) } } });
    expect(up.ok(), await up.text()).toBe(true);
    const picture = (await adminSelect<{ avatar_object_id: string }>("projects", `id=eq.${id}&select=avatar_object_id`))[0]!.avatar_object_id;

    const other = await browser.newContext();
    const member = await other.newPage();
    const heir = await newCreator(member, { name: "Keeping Kit" });
    const heirId = await creatorIdOf(heir.id);
    expect((await member.request.post(`/api/v1/communities/${id}/join`)).ok()).toBe(true);
    expect((await storedMediaNames(creatorId)).length).toBeGreaterThan(0);

    const gone = await page.request.post("/api/v1/account/delete", { data: { password: owner.password, confirm: "DELETE", spaces: [{ id, to: heirId }] } });
    expect(gone.status(), await gone.text()).toBe(200);
    expect(await storedMediaNames(creatorId)).toEqual([]);
    expect(await adminSelect("projects", `id=eq.${id}&select=creator_id,avatar_object_id`)).toEqual([{ creator_id: heirId, avatar_object_id: picture }]);
    await member.goto(`/communities/${id}`);
    const shown = member.locator(`img[src*="${picture}"]`).first();
    await expect.poll(() => shown.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await other.close();
  });
});
