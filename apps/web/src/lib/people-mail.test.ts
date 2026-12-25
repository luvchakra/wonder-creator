import { beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.fn();
const work: Array<() => Promise<void>> = [];
const budget = vi.fn();
const rpc = vi.fn();
const forgotten: string[] = [];
let ENV: Record<string, string> = {};
vi.mock("next/server", () => ({ after: (f: () => Promise<void>) => void work.push(f) }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail, close: () => {} }) } }));
vi.mock("./api", () => ({ checkBudget: (...a: unknown[]) => budget(...a) }));
vi.mock("./platform-connections", () => ({ platformEnv: async () => ENV }));
vi.mock("./supabase/service", () => ({
  serviceConfigured: () => true,
  serviceClient: () => ({ rpc, from: () => ({ delete: () => ({ eq: () => ({ eq: async (_: string, subject: string) => void forgotten.push(subject) }) }) }) }),
}));

import { emailPeople, MESSAGE_WAIT_MS, nameForMail, turnOffToken, turnOffTokenValid } from "./people-mail";

const [ME, YOU, THREAD] = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003"];
const message = { to: [ME, YOU], from: ME, kind: "messages", subject: THREAD, did: "sent you a message", open: "Read it and reply", path: `/messages/${THREAD}` } as const;
const invite = { to: [YOU], from: ME, kind: "invitations", subject: "crew:1", did: "invited you to work together", open: "See the invitation", path: "/crews/1" } as const;
const settle = async () => {
  for (const f of work.splice(0)) await f();
};
type Mail = { to: string[]; subject: string; text: string; headers: Record<string, string> };
const mail = () => sendMail.mock.calls[0]![0] as Mail;

beforeEach(() => {
  vi.useRealTimers();
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-key");
  work.length = forgotten.length = 0;
  sendMail.mockReset().mockResolvedValue({});
  budget.mockReset().mockResolvedValue(undefined);
  rpc.mockReset().mockResolvedValue({ data: [{ email: "you@example.com", sender: "Priya" }], error: null });
  ENV = { SMTP_HOST: "mail.example.com", SMTP_USER: "box@example.com", SMTP_PASS: "p", WONDERCREATOR_APP_ORIGIN: "https://app.example.com" };
});

describe("emails to people", () => {
  it("an invitation names who and where, and can be turned off from the email", async () => {
    emailPeople({ ...invite, to: [YOU, YOU, ME] });
    expect(sendMail).not.toHaveBeenCalled();
    await settle();
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(mail()).toMatchObject({ to: ["you@example.com"], subject: "[Wonder Creator] Priya invited you to work together" });
    expect(mail().text).toContain("https://app.example.com/crews/1");
    const link = new URL(/https:\S+email-off\S+/.exec(mail().text)![0]);
    expect(turnOffTokenValid(link.searchParams.get("c")!, "invitations", link.searchParams.get("t")!)).toBe(true);
    expect(mail().headers["List-Unsubscribe"]).toBe(`<https://app.example.com/api/v1/email-preferences/off${link.search}>`);
  });

  it("a message waits before asking whether it is still unread, and never goes to its writer", async () => {
    vi.useFakeTimers();
    emailPeople(message);
    const done = settle();
    await vi.advanceTimersByTimeAsync(MESSAGE_WAIT_MS - 1);
    expect(rpc).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(rpc.mock.calls).toEqual([["email_notice_claim", { p_to: YOU, p_from: ME, p_kind: "messages", p_subject: THREAD }]]);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the database says no, or with no mailbox or address of our own", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    emailPeople(invite);
    await settle();
    rpc.mockClear();
    for (const missing of ["SMTP_PASS", "WONDERCREATOR_APP_ORIGIN"]) {
      const full = ENV;
      ENV = { ...full, [missing]: "" };
      emailPeople(invite);
      await settle();
      ENV = full;
    }
    expect(rpc).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("forgets one that was over the cap or didn't send, so a later one can go, and never throws", async () => {
    budget.mockRejectedValueOnce(new Error("too many"));
    emailPeople(invite);
    await settle();
    sendMail.mockRejectedValueOnce(new Error("550"));
    emailPeople(invite);
    await settle();
    rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "down" } });
    emailPeople(invite);
    await settle();
    expect(forgotten).toEqual(["invitations:crew:1", "invitations:crew:1"]);
  });
});

describe("the name in an email", () => {
  it("keeps real names, in any script", () => {
    for (const n of ["Priya", "J. R. Rao", "Dr. Asha", "प्रिया शर्मा", "O'Neil & Co"]) expect(nameForMail(n)).toBe(n);
  });
  it("leaves out links, addresses and nothing at all, and keeps to one short line", () => {
    for (const n of ["Win at evil.com", "https://evil", "a@b.co", "www evil", "", null, "\u202e"]) expect(nameForMail(n)).toBe("Another creator");
    expect(nameForMail("A\r\nBcc: x")).toBe("A Bcc: x");
    expect([...nameForMail("é".repeat(200))]).toHaveLength(60);
  });
});

describe("the turn-off link", () => {
  it("works for one person and one kind", () => {
    const t = turnOffToken(YOU, "messages");
    expect(turnOffTokenValid(YOU, "messages", t)).toBe(true);
    expect(turnOffTokenValid(ME, "messages", t)).toBe(false);
    expect(turnOffTokenValid(YOU, "invitations", t)).toBe(false);
    expect(turnOffTokenValid(YOU, "messages", "")).toBe(false);
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(turnOffTokenValid(YOU, "messages", t)).toBe(false);
  });
});
