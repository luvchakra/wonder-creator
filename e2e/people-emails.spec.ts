import { expect, newCreator, test, turnOffEmailLink } from "./fixtures";

// Emails about messages and invitations (docs/people-emails.md). The local app has no mailbox, so nothing is sent; what
// is sent, and when, is covered by people-mail.test.ts and tests/db/people-emails.test.ts.

test.describe("Emails about messages and invitations", () => {
  test("are switched off in Settings, or from the email's own link without signing in", async ({ page, browser, consoleGuard }) => {
    consoleGuard.allow(/404/); // a link that has been changed, on purpose
    const me = await newCreator(page, { name: "Quiet Quinn" });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/settings?section=privacy");
    const messages = page.getByRole("switch", { name: "Email me about new messages" });
    const invitations = page.getByRole("switch", { name: "Email me about invitations and licence requests" });
    await expect(messages).toBeChecked();
    await expect(invitations).toBeChecked();
    await expect(page.getByText("Email isn't connected yet", { exact: false }).first()).toBeVisible();
    await messages.click();
    await expect(page.getByText("Turned off.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    const out = await browser.newContext();
    const signedOut = await out.newPage();
    const link = await turnOffEmailLink(me.id, "invitations");
    await signedOut.goto(link);
    const read = async () => ((await (await page.request.get("/api/v1/email-preferences")).json()) as { preferences: unknown }).preferences;
    expect(await read()).toEqual({ messages: false, invitations: true }); // opening it changed nothing
    await signedOut.getByRole("button", { name: "Turn off" }).click();
    await expect(signedOut.getByRole("status")).toContainText("We won’t email you about invitations and licence requests");
    expect(await read()).toEqual({ messages: false, invitations: false });

    // The link is for that one switch: it can't be pointed at another.
    await signedOut.goto(link.replace("k=invitations", "k=messages"));
    await expect(signedOut.getByRole("heading", { name: "This link doesn’t work" })).toBeVisible();
    expect((await signedOut.request.post(link.replace("/email-off", "/api/v1/email-preferences/off").replace("k=invitations", "k=messages"))).status()).toBe(404);
    await out.close();
  });
});
