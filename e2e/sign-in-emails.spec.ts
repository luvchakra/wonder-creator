import { createHmac } from "node:crypto";
import { createAuthUser, enrolTotp, expect, linkFromEmail, newCreatorWithoutPassword, plantStepUpCode, signInViaUi, test, unconfirmedSignUp, uid } from "./fixtures";

/** docs/sign-in-emails.md. The links open in a different browser from the one that asked, as they do on a phone. */
test.describe("sign-up and password reset emails", () => {
  const NEW_PASSWORD = "a-brand-new-password-42";

  test("a forgotten password can be replaced from the email, once", async ({ page, openContext, consoleGuard }) => {
    consoleGuard.allow(/status of 403 .*\/auth\/v1\/verify/); // the link used a second time
    const person = await createAuthUser("Reset Person");
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(person.email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText("a reset link is on its way")).toBeVisible();
    const link = await linkFromEmail(person.email, "Reset your Wonder Creator password");

    const phone = (await openContext("phone")).page;
    await phone.goto(link);
    await phone.reload(); // opening the page never spends the link
    await phone.getByRole("button", { name: "Continue" }).click();
    await expect(phone.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
    await phone.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
    await phone.getByLabel("Confirm new password").fill(NEW_PASSWORD);
    await phone.getByRole("button", { name: "Save new password" }).click();
    await phone.waitForURL((u) => !u.pathname.startsWith("/reset-password"));

    await page.goto(link);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("expired or was already used");
    await expect(page.getByRole("link", { name: "Send a new link" })).toBeVisible();
    await signInViaUi(page, { email: person.email, password: NEW_PASSWORD }, /^\/(onboarding|consent)?$/);
  });

  test("two-step verification is asked for before a reset", async ({ page }) => {
    const person = await createAuthUser("Careful Person");
    const secret = await enrolTotp(person, totp);
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(person.email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await page.goto(await linkFromEmail(person.email, "Reset your Wonder Creator password"));
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Code").fill(totp(secret));
    await page.getByRole("button", { name: "Verify" }).click();
    await page.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel("Confirm new password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Save new password" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/reset-password"));
  });

  test("someone with no password sets a first one, with a code or a reset link", async ({ page, openContext, consoleGuard }) => {
    consoleGuard.allow(/\/api\/v1\/account\/password/);
    const me = await newCreatorWithoutPassword(page, "Google Gita");
    await plantStepUpCode(me.id, "set a new password", "271828");
    const set = await page.request.post("/api/v1/account/password", { data: { current: "271828", next: NEW_PASSWORD } });
    expect(set.status()).toBe(200);
    await signInViaUi((await openContext("by code")).page, { email: me.email, password: NEW_PASSWORD }, /^\/$/);

    // Their first session came from a link too, so make a second person for the other way in.
    const other = await newCreatorWithoutPassword((await openContext("by link")).page, "Google Gopal");
    await page.context().clearCookies();
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(other.email);
    await page.waitForTimeout(1_500); // emails to one person are at least a second apart, and signing them in counts
    await page.getByRole("button", { name: "Send reset link" }).click();
    await page.goto(await linkFromEmail(other.email, "Reset your Wonder Creator password"));
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel("Confirm new password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Save new password" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/reset-password"));
    await signInViaUi((await openContext("after link")).page, { email: other.email, password: NEW_PASSWORD }, /^\/$/);
  });

  test("being signed in isn't enough to use the reset page", async ({ page, creator, consoleGuard }) => {
    consoleGuard.allow(/\/api\/v1\/account\/password\/reset/);
    await page.goto("/reset-password");
    await page.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel("Confirm new password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Save new password" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("This reset link has expired");
    const direct = await page.request.post("/api/v1/account/password", { data: { next: NEW_PASSWORD } });
    expect(direct.status()).toBe(403);
    await signInViaUi(page, creator, /^\/$/);
  });

  test("a new person confirms their email, and an unconfirmed one gets a new link by signing in", async ({ page, consoleGuard }) => {
    consoleGuard.allow(/status of 400 .*\/auth\/v1\/token\?grant_type=password/); // not confirmed yet
    const person = await unconfirmedSignUp(`e2e-${uid()}@example.com`);
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(person.email);
    await page.getByLabel("Password").fill(person.password);
    // Sign-in emails to one person are at least a second apart (config.toml, max_frequency), and making the account counts.
    await page.waitForTimeout(1_500);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("main").getByRole("status")).toContainText("We've emailed you a new link");
    await page.goto(await linkFromEmail(person.email, "Confirm your email address"));
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await page.waitForURL(/\/(onboarding|consent)/);
  });

  test("the sign-in email changes once it's you, and the links are opened", async ({ page, creator, openContext, consoleGuard }) => {
    consoleGuard.allow(/\/api\/v1\/account\/email/); // asked for the password, and a taken address, on purpose
    const next = `e2e-${uid()}@example.com`;
    const taken = await createAuthUser("Already Here");
    await page.goto("/settings?section=privacy");
    const panel = page.getByRole("region", { name: "Sign-in & security" });
    const confirm = page.getByRole("dialog", { name: "Confirm it's you" });
    const ask = async (email: string) => {
      await panel.getByLabel("New email").fill(email);
      await panel.getByRole("button", { name: "Send links" }).click();
    };
    await panel.getByRole("button", { name: "Change email" }).click();
    await ask(creator.email);
    await expect(panel.getByText("already your sign-in email")).toBeVisible();
    await ask(taken.email);
    await confirm.getByLabel("Password").fill("not-my-password-1");
    await confirm.getByRole("button", { name: "Confirm" }).click();
    await expect(confirm.getByText("That password isn't right.")).toBeVisible();
    await confirm.getByLabel("Password").fill(creator.password);
    await confirm.getByRole("button", { name: "Confirm" }).click();
    await expect(panel.getByText("That address can't be used")).toBeVisible();
    await ask(next);
    await confirm.getByLabel("Password").fill(creator.password);
    await confirm.getByRole("button", { name: "Confirm" }).click();
    await expect(panel.getByRole("status")).toContainText(`Waiting for you to confirm ${next}`);

    const phone = (await openContext("phone")).page;
    const old = await linkFromEmail(creator.email, "Confirm your new Wonder Creator sign-in email");
    const fresh = await linkFromEmail(next, "Confirm your new Wonder Creator sign-in email");
    expect(old).not.toBe(fresh);
    await phone.goto(old);
    await phone.getByRole("button", { name: "Confirm this address" }).click();
    // The live project needs both links. The local stack confirms addresses by itself, so there the first one is enough.
    const halfway = phone.getByRole("heading", { name: "One more to go" });
    await expect(halfway.or(phone.getByText(next).first())).toBeVisible();
    if (await halfway.isVisible()) {
      await phone.goto(fresh);
      await phone.getByRole("button", { name: "Confirm this address" }).click();
    }
    await phone.waitForURL(/\/settings/);
    await expect(phone.getByRole("region", { name: "Sign-in & security" }).getByText(next, { exact: true })).toBeVisible();
    await expect(phone.getByText("Waiting for you to confirm")).toHaveCount(0);
    await signInViaUi((await openContext("new address")).page, { email: next, password: creator.password }, /^\/$/);
  });

  test("the first of the two links says there's one more", async ({ page }) => {
    await page.route("**/auth/v1/verify**", (route) => route.fulfill({ json: { code: "200", msg: "Confirmation link accepted. Please proceed to confirm link sent to the other email" }, headers: { "access-control-allow-origin": "*" } }));
    await page.goto("/auth/confirm?token_hash=anything&type=email_change");
    await page.getByRole("button", { name: "Confirm this address" }).click();
    await expect(page.getByRole("heading", { name: "One more to go" })).toBeVisible();
  });

  test("a link with nothing in it says so", async ({ page }) => {
    await page.goto("/auth/confirm");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("expired or was already used");
    await expect(page.getByRole("link", { name: "Go to sign in" })).toBeVisible();
  });
});

/** The six digits an authenticator app would show now (RFC 6238). */
function totp(base32: string): string {
  const bits = [...base32.replace(/=+$/, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const at = mac[19]! & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
