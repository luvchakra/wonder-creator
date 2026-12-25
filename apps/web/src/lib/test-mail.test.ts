import { afterEach, describe, expect, it, vi } from "vitest";
import { smtpSink } from "./smtp-sink.testing";
import { mailProblem, sendTestEmail } from "./test-mail";

const env = (port: number) => ({ SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port), SMTP_USER: "hello@example.com", SMTP_PASS: "secret-pass-123" });

describe("the test email", () => {
  afterEach(() => vi.restoreAllMocks());

  it("goes from the saved mailbox to the address typed, and to nobody else", async () => {
    const sink = await smtpSink();
    try {
      const r = await sendTestEmail("admin@example.com", env(sink.port));
      expect(r.sent).toBe(true);
      expect(r.message).toContain("admin@example.com");
      expect(sink.seen.auth).toBe("hello@example.com:secret-pass-123");
      expect(sink.seen.rcpt).toHaveLength(1);
      expect(sink.seen.rcpt[0]).toContain("<admin@example.com>");
      expect(sink.seen.data).toMatch(/^Subject: Wonder Creator test email$/m);
      // The shared look, with the same words as plain text for mail apps (and spam filters) that want them.
      expect(sink.seen.data).toContain("Content-Type: multipart/alternative");
      expect(sink.seen.data).toMatch(/^Your mailbox is working\.$/m);
      expect(sink.seen.data).toContain("<h1");
      // The logo is a part of the message, beside the HTML that shows it, and not a named file.
      expect(sink.seen.data).toContain("Content-Type: multipart/related");
      expect(sink.seen.data).toMatch(/^Content-Disposition: inline$/m);
      expect(sink.seen.data).toMatch(/^Content-ID: <logo@wondercreator>$/im);
      expect(sink.seen.data).toMatch(/^Content-Type: image\/png$/m);
      expect(sink.seen.data).not.toContain("filename");
    } finally {
      sink.close();
    }
  });

  it("says the password was refused, without showing or logging it", async () => {
    const lines: string[] = [];
    for (const m of ["log", "info", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void lines.push(a.map(String).join(" ")));
    const sink = await smtpSink({ rejectAuth: true });
    try {
      const r = await sendTestEmail("admin@example.com", env(sink.port));
      expect(r.sent).toBe(false);
      expect(r.message).toMatch(/password.*535/);
      expect(`${r.message} ${lines.join(" ")}`).not.toContain("secret-pass-123");
      expect(lines.join(" ")).not.toContain("admin@example.com");
    } finally {
      sink.close();
    }
  });

  it("says so when nothing answers, and when no mailbox is saved", async () => {
    const sink = await smtpSink();
    sink.close();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await sendTestEmail("admin@example.com", env(sink.port))).message).toMatch(/couldn't be reached/);
    expect(await sendTestEmail("admin@example.com", {})).toMatchObject({ sent: false, message: expect.stringMatching(/no mailbox is connected/) });
  });

  it("tells a wrong server name, a refused address and a failed secure connection apart", () => {
    expect(mailProblem({ code: "EDNS" }, "smtp.nope.example", 465)).toContain("no mail server called smtp.nope.example");
    expect(mailProblem({ code: "EENVELOPE", responseCode: 550 }, "h", 465)).toMatch(/address you typed.*550/);
    expect(mailProblem({ code: "ETLS" }, "h", 587)).toContain("secure connection");
  });
});
