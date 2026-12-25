import { beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.fn();
const work: Array<() => Promise<void>> = [];
const budget = vi.fn();
let ENV: Record<string, string> = {};
vi.mock("next/server", () => ({ after: (f: () => Promise<void>) => void work.push(f) }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail, close: () => {} }) } }));
vi.mock("../api", () => ({ checkBudget: (...a: unknown[]) => budget(...a) }));
vi.mock("../platform-connections", () => ({ platformEnv: async () => ENV }));

import type { Db } from "@wonder/db";
import { answerSchema, filePrivacyRequestAndTell, remindOfDueRequests } from "../privacy-requests/service";
import { fileReport } from "./service";

const ID = "7d0f6a0e-3c51-4a55-8a4c-1f1f5a1b2c3d";
const saved = { id: ID, kind: "erasure", status: "received", due_at: "2027-01-23T10:00:00Z", created_at: "2026-12-24T10:00:00Z" };
const insertDb = (error: unknown = null) => ({ from: () => ({ insert: () => ({ error, select: () => ({ single: async () => ({ data: error ? null : saved, error }) }) }) }) }) as unknown as Db;
const dueDb = (due: string[]) => {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "in", "lt", "order"]) q[m] = () => q;
  q.limit = async () => ({ data: due.map((due_at) => ({ due_at })), error: null });
  return { from: () => q } as unknown as Db;
};
const settle = async () => {
  for (const f of work.splice(0)) await f();
};
const mail = () => sendMail.mock.calls[0]![0] as { to: string[]; subject: string; text: string };

beforeEach(() => {
  work.length = 0;
  sendMail.mockReset().mockResolvedValue({});
  budget.mockReset().mockResolvedValue(undefined);
  ENV = { WONDERCREATOR_PLATFORM_ADMIN_EMAILS: "admin@example.com", SMTP_HOST: "mail.example.com", SMTP_USER: "box@example.com", SMTP_PASS: "p", WONDERCREATOR_APP_ORIGIN: "https://app.example.com" };
});

describe("telling the administrators", () => {
  it("a report is emailed after it's saved, without anyone's words", async () => {
    await fileReport(insertDb(), "c1", "scrapbook_post", ID, { reason: "hate", details: "They wrote something vile" });
    expect(sendMail).not.toHaveBeenCalled();
    await settle();
    expect(mail()).toMatchObject({ to: ["admin@example.com"], subject: "[Wonder Creator] New report: Hate" });
    expect(mail().text).toContain("https://app.example.com/settings/reports");
    expect(mail().text).not.toContain("vile");
  });

  it("a privacy request is emailed with its date, without what was written", async () => {
    await filePrivacyRequestAndTell(insertDb(), "c1", { kind: "erasure", details: "my hospital photos" });
    await settle();
    expect(mail().subject).toBe("[Wonder Creator] Privacy request to answer by 23 January 2027");
    expect(mail().text).not.toContain("hospital");
  });

  it("nothing is emailed for one that wasn't saved, over the cap, or with no mailbox; filing still works", async () => {
    await expect(fileReport(insertDb({ code: "42501", message: "no" }), "c1", "profile", ID, { reason: "spam" })).rejects.toThrow();
    expect(work).toHaveLength(0);
    budget.mockRejectedValue(new Error("too many"));
    await fileReport(insertDb(), "c1", "profile", ID, { reason: "spam" });
    await settle();
    budget.mockResolvedValue(undefined);
    ENV = { WONDERCREATOR_PLATFORM_ADMIN_EMAILS: "admin@example.com" };
    await fileReport(insertDb(), "c1", "profile", ID, { reason: "spam" });
    await settle();
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe("the daily reminder", () => {
  const now = Date.parse("2026-12-24T04:00:00Z");
  it("says how many are due and how many are late", async () => {
    expect(await remindOfDueRequests(dueDb(["2026-12-20T04:00:00Z", "2026-12-29T04:00:00Z"]), now)).toBe(2);
    expect(mail().subject).toBe("[Wonder Creator] Privacy requests are late");
    expect(mail().text).toContain("2 due within a week, 1 of them already late");
  });
  it("is silent when nothing is due", async () => {
    expect(await remindOfDueRequests(dueDb([]), now)).toBe(0);
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe("an answer", () => {
  it("needs words to close a request, and only known outcomes", () => {
    expect(answerSchema.safeParse({ status: "in_progress" }).success).toBe(true);
    expect(answerSchema.safeParse({ status: "completed", response: " Erased today. " })).toMatchObject({ success: true, data: { response: "Erased today." } });
    for (const bad of [{}, { status: "completed" }, { status: "rejected", response: "   " }, { status: "received" }, { status: "completed", response: "x".repeat(4001) }]) expect(answerSchema.safeParse(bad).success).toBe(false);
  });
});
