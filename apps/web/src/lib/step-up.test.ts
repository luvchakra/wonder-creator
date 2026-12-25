import { beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.fn();
let ENV: Record<string, string> = {};
const signIn = vi.fn();
const service = vi.fn();
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail, close: () => {} }) } }));
vi.mock("./api", () => ({ checkBudget: async () => {} }));
vi.mock("./platform-connections", () => ({ platformEnv: async () => ENV }));
vi.mock("./supabase/service", () => ({ serviceClient: () => ({ rpc: service }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { signInWithPassword: signIn, signOut: async () => ({}) } }) }));

import type { Db } from "@wonder/db";
import { codeHash, maskEmail, requireStepUp } from "./step-up";

const ME = "7d0f6a0e-3c51-4a55-8a4c-1f1f5a1b2c3d";
const person = (hasPassword: boolean | null) =>
  ({
    auth: { getUser: async () => ({ data: { user: { id: ME, email: "mira@example.com" } } }) },
    rpc: async (fn: string) => (fn === "account_has_password" ? { data: hasPassword, error: hasPassword === null ? { code: "08006" } : null } : { data: null, error: null }),
  }) as unknown as Db;
const DO = "delete your account";

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SUPABASE_SECRET_KEY = "test-key";
  ENV = { SMTP_HOST: "smtp.example.com", SMTP_USER: "app@example.com", SMTP_PASS: "x" };
  sendMail.mockResolvedValue({});
  service.mockImplementation(async (fn: string) => ({ data: fn === "step_up_code_store" ? true : null, error: null }));
});

describe("confirming it's you", () => {
  it("someone with a password is asked for it, and an emailed code never stands in", async () => {
    await expect(requireStepUp(person(true), ME, undefined, DO)).rejects.toMatchObject({ code: "step_up_required", details: { method: "password" } });
    signIn.mockResolvedValue({ error: { message: "no" } });
    await expect(requireStepUp(person(true), ME, "123456", DO)).rejects.toMatchObject({ code: "step_up_required", message: "That password isn't right." });
    signIn.mockResolvedValue({ error: null });
    await requireStepUp(person(true), ME, "right", DO);
    expect(service).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("someone without one is emailed a code at their own address; only its hash is kept", async () => {
    await expect(requireStepUp(person(false), ME, undefined, DO)).rejects.toMatchObject({ code: "step_up_required", details: { method: "code" }, message: expect.stringContaining("m•••@example.com") });
    const mail = sendMail.mock.calls[0]![0] as { to: string[]; subject: string; text: string };
    const code = /^Your code to delete your account\.\n\n(\d{6})\n/.exec(mail.text)![1]!;
    expect(mail.to).toEqual(["mira@example.com"]);
    expect(mail.subject).not.toContain(code);
    expect(service).toHaveBeenCalledWith("step_up_code_store", { p_user: ME, p_action: DO, p_hash: codeHash(ME, DO, code) });
  });

  it("passes only when the database says the code is right", async () => {
    service.mockResolvedValue({ data: "ok", error: null });
    await requireStepUp(person(false), ME, "123 456", DO);
    expect(service).toHaveBeenCalledWith("step_up_code_use", { p_user: ME, p_action: DO, p_hash: codeHash(ME, DO, "123456") });
    service.mockResolvedValue({ data: "wrong", error: null });
    await expect(requireStepUp(person(false), ME, "123456", DO)).rejects.toMatchObject({ message: "That code isn't right." });
    service.mockResolvedValue({ data: "expired", error: null });
    await expect(requireStepUp(person(false), ME, "123456", DO)).rejects.toMatchObject({ code: "step_up_required" });
    service.mockResolvedValue({ data: null, error: { code: "08006" } });
    await expect(requireStepUp(person(false), ME, "123456", DO)).rejects.toMatchObject({ code: "internal" });
  });

  it("says so when no mailbox is connected or the email doesn't go, and leaves no code behind", async () => {
    ENV = {};
    await expect(requireStepUp(person(false), ME, undefined, DO)).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(service).not.toHaveBeenCalled();
    ENV = { SMTP_HOST: "smtp.example.com", SMTP_USER: "app@example.com", SMTP_PASS: "x" };
    sendMail.mockRejectedValue(new Error("535"));
    await expect(requireStepUp(person(false), ME, undefined, DO)).rejects.toMatchObject({ code: "provider_failed" });
    expect(service).toHaveBeenCalledWith("step_up_code_drop", { p_user: ME });
  });

  it("lets nobody through when it can't tell, or for somebody else", async () => {
    await expect(requireStepUp(person(null), ME, "123456", DO)).rejects.toMatchObject({ code: "internal" });
    await expect(requireStepUp(person(false), "someone-else", "123456", DO)).rejects.toMatchObject({ code: "unauthenticated" });
  });

  it("a hash is good for one person and one action, and shows only the start of the address", () => {
    expect(new Set([codeHash("a", DO, "111111"), codeHash("b", DO, "111111"), codeHash("a", "issue a refund", "111111")]).size).toBe(3);
    expect(maskEmail("k@example.com")).toBe("k•••@example.com");
  });
});
