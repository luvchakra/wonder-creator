import "server-only";
import { log } from "@wonder/core";
import { DEFAULT_APP_NAME } from "@wonder/ui/app-name";
import { getBranding } from "../branding";
import { smtpConfig, smtpTransport } from "../contact-mail";
import { attachmentName, FORMAT_MIME, kindleAddress, kindleMaxBytes, type BookFormat, type KindleError } from "./formats";

/**
 * Send to Kindle (docs/books.md): a book goes to the creator's own Kindle address as an email attachment, through the
 * operator's mailbox over SMTP — the same one the Contact page uses (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
 * `SMTP_PASS`). Amazon only accepts mail from addresses the creator has put on their Approved Personal Document E-mail
 * List, so the sender shown in Settings (`KINDLE_FROM_EMAIL`, else the mailbox itself) must be the one used here.
 * "Sent" means the mailbox accepted it; Amazon then delivers it, or emails the creator if the sender isn't approved.
 * Without a mailbox it says "not connected" rather than pretending. Never throws, and never logs a title or address.
 */

type Env = Record<string, string | undefined>;
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

/** The address books are sent from: what the creator approves in their Amazon account. Null when no mailbox is connected. */
export function kindleSender(env: Env = process.env): string | null {
  const smtp = smtpConfig(env);
  if (!smtp) return null;
  const from = env.KINDLE_FROM_EMAIL?.trim().toLowerCase();
  return from && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from) ? from : smtp.user.toLowerCase();
}

export interface KindleMail {
  to: string;
  title: string;
  format: BookFormat;
  bytes: Uint8Array;
}
export type KindleSendResult = { sent: true } | { sent: false; error: KindleError };

export async function sendToKindle(m: KindleMail, env: Env = process.env): Promise<KindleSendResult> {
  const to = kindleAddress(m.to);
  if (!to) return { sent: false, error: "no_address" };
  const smtp = smtpConfig(env);
  const from = kindleSender(env);
  if (!smtp || !from) return { sent: false, error: "not_connected" };
  if (m.bytes.byteLength > kindleMaxBytes(env)) return { sent: false, error: "too_large" };

  // A large book takes a while to hand over: allow two minutes of silence before giving up.
  const { name } = await getBranding();
  const transport = smtpTransport(smtp, 120_000);
  try {
    await transport.sendMail({
      from: name === DEFAULT_APP_NAME ? `${name} <${from}>` : { name, address: from },
      to,
      // One line: a title can't add headers. Amazon ignores the subject and the body; they are for the mailbox's own record.
      subject: oneLine(m.title).slice(0, 150) || "Book",
      text: `Sent to your Kindle from your books in ${name}.`,
      attachments: [{ filename: attachmentName(m.title, m.format), content: Buffer.from(m.bytes.buffer, m.bytes.byteOffset, m.bytes.byteLength), contentType: FORMAT_MIME[m.format] }],
    });
    return { sent: true };
  } catch (e) {
    // The provider's error (e.g. "552 message too large") says what to fix; it never contains the password.
    log("error", "mail.kindle_failed", { error: e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300) });
    const tooLarge = e instanceof Error && /\b(552|message (size|too)|too large|size limit)\b/i.test(e.message);
    return { sent: false, error: tooLarge ? "too_large" : "send_failed" };
  } finally {
    transport.close();
  }
}
