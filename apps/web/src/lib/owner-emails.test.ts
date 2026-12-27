import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.fn();
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail, close: () => {} }) } }));

import { sendOwnerMail } from "./admin-mail";
import { mailContactMessage } from "./contact-mail";
import { ownerEmailList, ownerRecipients, publishOwnerEmails } from "./owner-emails";

const KEY = "k".repeat(43);
const ENV = { PORTAL_EMAIL_KEY: KEY, WONDERCREATOR_PLATFORM_ADMIN_EMAILS: "admin@example.com,second@example.com", WONDERCREATOR_CONTACT_EMAIL: "hello@example.com", SMTP_HOST: "mail.example.com", SMTP_USER: "box@example.com", SMTP_PASS: "p" };
const portal = vi.fn();
const says = (body: unknown, status = 200) => portal.mockImplementation(async () => new Response(JSON.stringify(body), { status }));
const own = ["admin@example.com"];
const send = (env: Record<string, string | undefined> = ENV) => sendOwnerMail("new-report", env, "New report", { title: "A report" }, () => {});
let logged: string[];

beforeEach(() => {
  logged = [];
  sendMail.mockReset().mockResolvedValue({});
  vi.stubGlobal("fetch", portal.mockReset());
  for (const m of ["info", "warn", "error", "log"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logged.push(a.map(String).join(" ")));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("who gets an email to the owner", () => {
  it("exactly the addresses typed in the portal, which is told only which email it is", async () => {
    says({ ok: true, to: ["new@example.com"] });
    expect(await send()).toBe(true);
    expect(sendMail.mock.calls[0]![0].to).toEqual(["new@example.com"]);
    expect(portal).toHaveBeenCalledOnce();
    const [url, init] = portal.mock.calls[0]!;
    expect(url).toBe("https://wonderapps.biz/api/app-emails");
    expect(init).toMatchObject({ method: "POST", redirect: "error", body: '{"send":"new-report"}', headers: { Authorization: `Bearer ${KEY}` } });
  });

  it("nobody when it is switched off there, and that isn't a failure to try again", async () => {
    says({ ok: true, to: [] });
    expect(await send()).toBe(true);
    expect(await mailContactMessage({ id: "feedback", name: "Asha", email: "a@example.com", topic: "Idea", message: "Hello there" }, ENV)).toMatchObject({ sent: false, recipients: [] });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("the app's own setting when the portal refuses, is down, or answers something else; the key is never logged", async () => {
    // Warnings are silent under test.
    vi.stubEnv("NODE_ENV", "production");
    for (const bad of [
      () => says({ ok: true, to: ["x@example.com"] }, 404),
      () => says({ ok: false, to: [] }),
      () => says({ ok: true }),
      () => says({ ok: true, to: ["x@example.com", "not an address"] }),
      () => portal.mockImplementation(async () => new Response("<html>")),
      () => portal.mockRejectedValue(new Error(`refused ${KEY}`)),
    ]) {
      bad();
      sendMail.mockClear();
      expect(await send()).toBe(true);
      expect(sendMail.mock.calls[0]![0].to).toEqual(["admin@example.com", "second@example.com"]);
    }
    expect(logged.join(" ")).toContain("owner_emails.");
    expect(logged.join(" ")).not.toContain(KEY);
  });

  it("the app's own setting when there's no answer in four seconds", async () => {
    const wait = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort(new DOMException("slow", "TimeoutError")));
    portal.mockImplementation(async (_url, init: RequestInit) => init.signal!.throwIfAborted());
    expect(await ownerRecipients("app-error", own, ENV)).toEqual(own);
    expect(wait).toHaveBeenCalledWith(4_000);
  });

  it("the portal isn't asked without a key, or with no mailbox to send from: each question counts as an email", async () => {
    expect(await send({ ...ENV, PORTAL_EMAIL_KEY: undefined })).toBe(true);
    expect(await send({ ...ENV, SMTP_PASS: undefined })).toBe(false);
    expect(portal).not.toHaveBeenCalled();
  });

  it("Contact messages and feedback follow it too, each under its own name", async () => {
    says({ ok: true, to: ["inbox@example.com"] });
    for (const id of ["contact-message", "feedback"] as const) expect(await mailContactMessage({ id, name: "Asha", email: "a@example.com", topic: "Hi", message: "Hello there" }, ENV)).toMatchObject({ sent: true, recipients: ["inbox@example.com"] });
    expect(portal.mock.calls.map((c) => c[1].body)).toEqual(['{"send":"contact-message"}', '{"send":"feedback"}']);
  });
});

it("the list has every email once, with an address or the reason it has none", async () => {
  says({ ok: true });
  const whose = { admins: ["admin@example.com"], contact: ["hello@example.com"] };
  await publishOwnerEmails(whose, ENV);
  const { emails } = JSON.parse(portal.mock.calls[0]![1].body) as { emails: ReturnType<typeof ownerEmailList> };
  expect(new Set(emails.map((e) => e.id)).size).toBe(emails.length);
  for (const e of emails) expect("to" in e ? e.to.length : e.fixed.length).toBeGreaterThan(0);
  expect(emails.find((e) => e.id === "feedback")).toMatchObject({ to: ["hello@example.com"] });
  expect(emails.find((e) => e.id === "app-error")).toMatchObject({ to: ["admin@example.com"] });
  expect(emails.find((e) => e.id === "account-emails")).toMatchObject({ category: "signin", fixed: "Goes to the address of the account" });
  expect(JSON.stringify(emails)).not.toContain('"own"');
});
