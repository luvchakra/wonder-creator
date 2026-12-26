import { beforeEach, expect, it, vi } from "vitest";

const sendMail = vi.fn();
let ENV: Record<string, string> = {};
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail, close: () => {} }) } }));
vi.mock("./platform-connections", () => ({ platformEnv: async () => ENV }));

import { mailAccountDeleted } from "./account-deleted-mail";

beforeEach(() => {
  sendMail.mockReset().mockResolvedValue({});
  ENV = { SMTP_HOST: "mail.example.com", SMTP_USER: "box@example.com", SMTP_PASS: "p", WONDERCREATOR_APP_ORIGIN: "https://app.example.com" };
});

it("says the account is gone, to its own address, with a way to say it wasn't them", async () => {
  await mailAccountDeleted("me@example.com");
  expect(sendMail).toHaveBeenCalledTimes(1);
  const mail = sendMail.mock.calls[0]![0] as { to: string[]; subject: string; text: string };
  expect(mail).toMatchObject({ to: ["me@example.com"], subject: "[Wonder Creator] Your account has been deleted" });
  expect(mail.text).toContain("https://app.example.com/contact");
});

it("sends nothing without a mailbox, and a failed send doesn't throw", async () => {
  sendMail.mockRejectedValue(new Error("535 no"));
  await expect(mailAccountDeleted("me@example.com")).resolves.toBeUndefined();
  ENV = {};
  sendMail.mockClear();
  await mailAccountDeleted("me@example.com");
  expect(sendMail).not.toHaveBeenCalled();
});
