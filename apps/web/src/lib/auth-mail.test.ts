import { createHmac, randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendAppMail = vi.fn(async (..._: unknown[]) => true);
const sendOwnerMail = vi.fn(async (..._: unknown[]) => true);
vi.mock("server-only", () => ({}));
vi.mock("./admin-mail", () => ({ sendAppMail, sendOwnerMail, FOR_ADMINS: {} }));
let env: Record<string, string | undefined> = {};
vi.mock("./platform-connections", () => ({ platformEnv: async () => env }));
const { authMails, authMailSchema, sendAuthMail, siteThatSigned, tellUndelivered, TEST_SITE, undeliveredSchema } = await import("./auth-mail");

const LIVE = `v1,whsec_${randomBytes(32).toString("base64")}`;
const TEST = `v1,whsec_${randomBytes(32).toString("base64")}`;
const secrets = { WONDERCREATOR_AUTH_EMAIL_SECRET: LIVE, WONDERCREATOR_AUTH_EMAIL_SECRET_TEST: TEST };
const A = "aaaaaaaa1111aaaaaaaaaaaa";
const B = "bbbbbbbb2222bbbbbbbbbbbb";

function signed(body: string, secret: string, at = Math.floor(Date.now() / 1000)) {
  const sig = createHmac("sha256", Buffer.from(secret.replace("v1,whsec_", ""), "base64")).update(`id.${at}.${body}`).digest("base64");
  return new Headers({ "webhook-id": "id", "webhook-timestamp": String(at), "webhook-signature": `v1,${sig}` });
}
const asked = (kind: string, more: object = {}, user: object = {}) =>
  authMailSchema.parse({ user: { email: "mira@example.com", ...user }, email_data: { email_action_type: kind, token_hash: A, ...more } });

describe("who may ask for an email", () => {
  it("each site's Supabase, told apart by its own secret", () => {
    expect(siteThatSigned(signed("{}", LIVE), "{}", secrets)).toBe("live");
    expect(siteThatSigned(signed("{}", TEST), "{}", secrets)).toBe("test");
  });
  it("nobody else: no signature, another key, a changed body, an old request, or no secret set", () => {
    expect(siteThatSigned(new Headers(), "{}", secrets)).toBeNull();
    expect(siteThatSigned(signed("{}", `v1,whsec_${randomBytes(32).toString("base64")}`), "{}", secrets)).toBeNull();
    expect(siteThatSigned(signed("{}", LIVE), '{"a":1}', secrets)).toBeNull();
    expect(siteThatSigned(signed("{}", LIVE, Math.floor(Date.now() / 1000) - 600), "{}", secrets)).toBeNull();
    expect(siteThatSigned(signed("{}", LIVE), "{}", {})).toBeNull();
    expect(siteThatSigned(signed("{}", "v1,whsec_"), "{}", { WONDERCREATOR_AUTH_EMAIL_SECRET: "" })).toBeNull();
  });
});

describe("what is sent", () => {
  it("a sign-up and a reset get one email, with a subject of its own and a link to the confirm page", () => {
    const [m] = authMails(asked("signup"))!;
    expect(m).toMatchObject({ to: "mira@example.com", subject: "Confirm your email address (request 1111)", body: { action: { path: `/auth/confirm?token_hash=${A}&type=signup` } } });
    expect(authMails(asked("recovery", { token_hash: `pkce_${B}` }))![0]!.subject).toBe("Reset your password (request 2222)");
  });
  it("a new address: each inbox gets its own link (Supabase names the two the other way round)", () => {
    const mails = authMails(asked("email_change", { token_hash_new: B }, { new_email: "new@example.com" }))!;
    expect(mails.map((m) => [m.to, m.body.action!.path])).toEqual([
      ["mira@example.com", `/auth/confirm?token_hash=${B}&type=email_change`],
      ["new@example.com", `/auth/confirm?token_hash=${A}&type=email_change`],
    ]);
  });
  it("a token that isn't one is refused, and so is a kind the app doesn't write", async () => {
    expect(() => asked("signup", { token_hash: '"><a href="https://evil.example">' })).toThrow();
    expect(authMails(asked("magiclink"))).toBeNull();
    await expect(sendAuthMail(asked("magiclink"), "live")).rejects.toThrow();
  });
});

describe("sending", () => {
  beforeEach(() => {
    sendAppMail.mockReset().mockResolvedValue(true);
    env = { SMTP_HOST: "mail.example.com", SMTP_USER: "app@example.com", SMTP_PASS: "x", WONDERCREATOR_APP_ORIGIN: "https://live.example", WONDERCREATOR_PLATFORM_ADMIN_EMAILS: "owner@example.com" };
  });
  it("tries once more after a failure, and says so when both fail", async () => {
    sendAppMail.mockResolvedValueOnce(false);
    expect(await sendAuthMail(asked("signup"), "live")).toBe(true);
    expect(sendAppMail).toHaveBeenCalledTimes(2);
    sendAppMail.mockResolvedValue(false);
    expect(await sendAuthMail(asked("signup"), "live")).toBe(false);
  });
  it("without a mailbox it fails, so the database asks again", async () => {
    env = {};
    await expect(sendAuthMail(asked("signup"), "live")).rejects.toThrow("mailbox");
  });
  it("one that never went out is told to the administrators, and only them", async () => {
    expect(undeliveredSchema.safeParse(asked("signup")).success).toBe(false);
    expect(await tellUndelivered(undeliveredSchema.parse({ undelivered: 2 }).undelivered, "live")).toBe(true);
    expect(sendOwnerMail.mock.calls[0]![0]).toBe("account-email-failed");
    expect(sendOwnerMail.mock.calls[0]![2]).toBe("An account email couldn’t be sent");
    expect(sendAppMail).not.toHaveBeenCalled();
  });
  it("the test site's emails link to it, say so, and reach only the administrators' own mailboxes", async () => {
    await sendAuthMail(asked("signup", {}, { email: "Owner+try@example.com" }), "test");
    const [from, to, subject] = sendAppMail.mock.calls[0]!;
    expect(from).toMatchObject({ WONDERCREATOR_APP_ORIGIN: TEST_SITE });
    expect([to, subject]).toEqual([["Owner+try@example.com"], "Test site: Confirm your email address (request 1111)"]);
    await expect(sendAuthMail(asked("signup"), "test")).rejects.toThrow("own team");
    await expect(sendAuthMail(asked("email_change", { token_hash_new: B }, { email: "owner@example.com", new_email: "someone@example.com" }), "test")).rejects.toThrow("own team");
    expect(sendAppMail).toHaveBeenCalledTimes(1);
  });
});
