import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { NOTICE_VERSION } from "../packages/creator-identity/src/privacy-options";
import { agreedToOlderNotice, createAuthUser, expect, pngBytes, sendItem, signInViaUi, test, uid, uploadViaInbox } from "./fixtures";

// Privacy compliance (GDPR / DPDP): notice and consent before use, choices and requests in Settings, a full export.
test.describe("Privacy", () => {
  test("a new account reads the notice and agrees before anything else; optional choices are off unless chosen", async ({ page }, info) => {
    const user = await createAuthUser("Asha Notice");
    await page.setViewportSize({ width: 390, height: 844 });
    await signInViaUi(page, user, /^\/consent$/);
    // Nothing else opens until they agree.
    await page.goto("/");
    await expect(page).toHaveURL(/\/consent$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Before you begin");
    const analytics = page.getByRole("checkbox", { name: /usage measures/ });
    await expect(analytics).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: /emails/ })).not.toBeChecked();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Tick the box" })).toBeVisible();
    await page.getByRole("checkbox", { name: /18 or older/ }).check();
    await analytics.check();
    await info.attach("consent-390.png", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL((u) => u.pathname === "/onboarding");
    const { consents } = (await (await page.request.get("/api/v1/privacy/consents")).json()) as { consents: Array<{ purpose: string; granted: boolean }> };
    expect(Object.fromEntries(consents.map((c) => [c.purpose, c.granted]))).toEqual({ terms: true, privacy_notice: true, age_confirmation: true, product_analytics: true, product_emails: false });
    // Once agreed, the prompt doesn't come back.
    await page.goto("/consent");
    await expect(page).not.toHaveURL(/\/consent$/);
  });

  test("only the Privacy notice is new: one line, its link and the choice; nothing opens until they agree, and only that is recorded", async ({ page, creator, consoleGuard }) => {
    const latest = async () => {
      const { consents } = (await (await page.request.get("/api/v1/privacy/consents")).json()) as { consents: Array<{ purpose: string; notice_version: string; created_at: string }> };
      return Object.fromEntries(consents.map((c) => [c.purpose, c]));
    };
    const terms = (await latest()).terms;
    await agreedToOlderNotice(creator.id);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/materials");
    await expect(page).toHaveURL(/\/consent$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Please agree to our updated privacy page.");
    await expect(page.getByRole("link", { name: "privacy page" })).toHaveAttribute("href", "/legal/privacy");
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "No, thank you" })).toBeInViewport({ ratio: 1 });
    // Opening another page instead of answering leads back here.
    await page.goto("/");
    await expect(page).toHaveURL(/\/consent$/);

    consoleGuard.allow(/500 \(Internal Server Error\)/);
    await page.route("**/api/v1/privacy/consents", (r) => r.fulfill({ status: 500, json: {} }));
    await page.getByRole("button", { name: "Yes, I agree" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "We couldn’t save that" })).toBeVisible();
    await page.unroute("**/api/v1/privacy/consents");
    await page.getByRole("button", { name: "Yes, I agree" }).click();
    await page.waitForURL((u) => u.pathname === "/");
    const now = await latest();
    expect(now.privacy_notice!.notice_version).toBe(NOTICE_VERSION);
    expect(now.terms).toEqual(terms);

    // A no records nothing and signs them out.
    await agreedToOlderNotice(creator.id);
    await page.goto("/");
    await page.getByRole("button", { name: "No, thank you" }).click();
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("Settings: change a choice, make a request with a due date, and export everything", async ({ page, creator }, info) => {
    await page.goto("/settings?section=privacy");
    const panel = page.getByRole("region", { name: "Your data & choices" });
    await panel.getByRole("switch", { name: /emails/ }).click();
    await expect(panel.getByRole("status").filter({ hasText: "Turned on." })).toBeVisible();

    await panel.getByRole("button", { name: "Make a privacy request" }).click();
    await panel.getByLabel("What would you like?").selectOption("correction");
    await panel.getByLabel("Details").fill("My old surname is still on an early Creation.");
    await panel.getByRole("button", { name: "Send request" }).click();
    await expect(panel.getByRole("status").filter({ hasText: /Received\. We.ll answer by/ })).toBeVisible();
    const list = panel.getByRole("list", { name: "Your privacy requests" });
    await expect(list).toContainText("Correct or complete my data");
    await expect(list).toContainText(/Received · answer by/);
    await info.attach("privacy-settings.png", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

    // Export my data: a .zip with every row and the creator's own files.
    const name = `lantern-${uid()}`;
    const png = pngBytes();
    await uploadViaInbox(page, [{ name: `${name}.png`, mimeType: "image/png", buffer: png }]);
    await expect(sendItem(page, name).getByLabel("Ready")).toBeVisible({ timeout: 30_000 });
    await page.goto("/settings?section=privacy");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Export my data/ }).click()]);
    expect(download.suggestedFilename()).toBe("wonder-creator-export.zip");
    await expect(page.getByText(/Your download is starting/)).toBeVisible();
    const zip = unzipSync(readFileSync(await download.path()));
    const photo = Object.keys(zip).find((n) => n.startsWith("files/") && n.includes(name))!;
    expect(Buffer.from(zip[photo]).equals(png)).toBe(true);
    const listed = JSON.parse(strFromU8(zip["files.json"])) as Array<{ storage_object_id: string; file: string }>;
    const data = JSON.parse(strFromU8(zip["data.json"])) as Record<string, unknown>;
    const material = (data.creative_materials as Array<{ title: string; storage_object_id: string }>).find((m) => m.title.includes(name))!;
    expect(listed.find((f) => f.storage_object_id === material.storage_object_id)?.file).toBe(photo);
    expect((await page.request.get("/api/v1/account/export?after=nonsense")).status()).toBe(422);
    expect((data.account as { email: string }).email).toBe(creator.email);
    expect(data.noticeVersion).toBeTruthy();
    expect((data.consent_records as Array<{ purpose: string }>).some((c) => c.purpose === "product_emails")).toBe(true);
    expect(data.privacy_requests as unknown[]).toHaveLength(1);
    expect(data).toHaveProperty("artifacts");
    expect(data).toHaveProperty("scrapbook_posts");
  });

  test("the notice, terms and subprocessors are public; sign-up asks for agreement", async ({ browser }) => {
    const page = await (await browser.newContext()).newPage();
    for (const [path, heading] of [
      ["/legal/privacy", "Privacy notice"],
      ["/legal/terms", "Terms of Service"],
      ["/legal/subprocessors", "Subprocessors"],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    }
    await page.goto("/legal/privacy");
    for (const s of ["Who we are", "Connected accounts and Google data", "Your rights", "Grievances and complaints", "How long we keep it", "International transfers", "Children"]) await expect(page.getByRole("heading", { name: s })).toBeVisible();
    await page.goto("/legal/terms");
    for (const s of ["This agreement", "Your work stays yours", "Reports and copyright complaints", "Liability", "Law and disputes"]) await expect(page.getByRole("heading", { name: s })).toBeVisible();
    await page.goto("/sign-up");
    await page.getByLabel("Your name").fill("No Box");
    await page.getByLabel("Email").fill("no-box@example.com");
    await page.getByLabel("Password").fill("e2e-password-0123456789");
    await page.getByRole("button", { name: /Let's begin/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Tick the box" })).toBeVisible();
    await expect(page).toHaveURL(/\/sign-up$/);
  });
});
