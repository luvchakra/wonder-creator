import "server-only";
import { log } from "@wonder/core";
import { appOrigin, fromNamed, smtpConfig, smtpTransport } from "./contact-mail";
import { mailBrand } from "./mail-brand";
import { mailLayout } from "./mail-layout";

/**
 * "Send test email" in Platform admin › Platform connections › Email: one short message from the saved mailbox, so an
 * administrator can see whether it really sends. "Sent" means the mail server accepted it; whether it arrives is for the
 * inbox to say. Never throws, and never logs or returns the password.
 */

type Env = Record<string, string | undefined>;
export type TestMailResult = { sent: boolean; message: string };

/** What to fix, from nodemailer's error code; the mail server's own number is added when it gave one. */
export function mailProblem(e: unknown, host: string, port: number): string {
  const { code, responseCode } = (e ?? {}) as { code?: string; responseCode?: number };
  const said = responseCode ? ` (the mail server said ${responseCode})` : "";
  if (code === "EAUTH") return `Not sent: the mail server refused the mailbox or its password${said}. Check both; some providers need an app password.`;
  if (code === "EDNS" || code === "ENOTFOUND") return `Not sent: there's no mail server called ${host}. Check its name.`;
  if (code === "ETLS") return `Not sent: ${host} wouldn't make a secure connection on port ${port}. Try the other port, 465 or 587.`;
  if (code === "EENVELOPE") return `Not sent: the mail server refused the sender or the address you typed${said}.`;
  if (responseCode) return `Not sent: the mail server refused the message${said}.`;
  return `Not sent: ${host} couldn't be reached on port ${port}. Check the mail server and the port (465 or 587).`;
}

export async function sendTestEmail(to: string, env: Env = process.env): Promise<TestMailResult> {
  const smtp = smtpConfig(env);
  if (!smtp) return { sent: false, message: "Not sent: no mailbox is connected yet. Save the mail server, mailbox and password first." };
  const brand = await mailBrand();
  const transport = smtpTransport(smtp);
  try {
    await transport.sendMail({
      from: fromNamed(smtp, brand.name),
      to: { name: "", address: to },
      subject: `${brand.name} test email`,
      ...mailLayout(
        {
          title: "Your mailbox is working",
          lines: ["This is a test from Wonder Creator. If you’re reading it, the mailbox you saved can send email.", "Messages, invitations and confirmation codes go out from the same mailbox and look like this one."],
          action: { label: "Open Platform connections", path: "/admin/connections" },
          footer: { text: "Someone pressed Send test email in Platform admin and typed this address." },
        },
        appOrigin(env),
        brand,
      ),
    });
    return { sent: true, message: `Sent to ${to} from ${smtp.user}. If it isn't there in a few minutes, look in spam.` };
  } catch (e) {
    const { code, responseCode } = (e ?? {}) as { code?: string; responseCode?: number };
    // A warning, not an error: the administrator is looking at the answer. Codes only; the text can quote addresses.
    log("warn", "mail.test_failed", { code: code ?? "unknown", responseCode });
    return { sent: false, message: mailProblem(e, smtp.host, smtp.port) };
  } finally {
    transport.close();
  }
}
