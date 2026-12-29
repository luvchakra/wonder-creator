import "server-only";
import { log } from "@wonder/core";
import nodemailer from "nodemailer";
import { DEFAULT_APP_NAME } from "@wonder/ui/app-name";
import { mailBrand } from "./mail-brand";
import { mailLayout } from "./mail-layout";
import { ownerRecipients } from "./owner-emails";

/**
 * Tells the team when someone sends a message from /contact (owner, 8 Oct 2026: "implement similar to [WonderWorks]").
 * The message is already saved before this runs; this only mails it on, through the operator's own mailbox over SMTP —
 * the same one WonderWorks uses (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, e.g. GoDaddy's
 * smtpout.secureserver.net with connect@wonderapps.biz). It goes to `CONTACT_NOTIFY_EMAILS` (comma-separated) or, when
 * that isn't set, to the inbox shown on the Contact page (`WONDERCREATOR_CONTACT_EMAIL`), unless the owner typed another
 * address in the WonderApps portal (owner-emails.ts). Without SMTP settings it says
 * so in the server log instead of pretending to deliver. Never throws: a mail failure never fails the sender's message.
 */

/** The environment variables read here (process.env in the app; a plain object in tests). */
type Env = Record<string, string | undefined>;

export interface ContactMessage {
  /** Which of the owner's emails this is (owner-emails.ts). */
  id: "contact-message" | "feedback";
  name: string;
  email: string;
  topic: string;
  message: string;
  page?: string | null;
  /** The email's heading, when it didn't come from the Contact page. */
  title?: string;
}

/** Splits, trims, dedupes and validates a comma-separated address list. A `mailto:` prefix is fine; anything else invalid is dropped. */
export function parseEmailList(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const addr = part.trim().replace(/^mailto:/i, "").toLowerCase();
    if (addr && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) seen.add(addr);
  }
  return [...seen];
}

/** Who is told: `CONTACT_NOTIFY_EMAILS`, else the Contact page's own inbox. */
export function contactRecipients(env: Env = process.env): string[] {
  const listed = parseEmailList(env.CONTACT_NOTIFY_EMAILS);
  return listed.length ? listed : parseEmailList(env.WONDERCREATOR_CONTACT_EMAIL);
}

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  /** The From header: the mailbox itself under the app's default name, unless `CONTACT_FROM_EMAIL` says otherwise. `fromNamed` puts the current name on it. */
  from: string;
}

/** SMTP settings from the environment, or null when any required one is missing. */
export function smtpConfig(env: Env = process.env): SmtpConfig | null {
  const host = env.SMTP_HOST?.trim();
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASS;
  if (!host || !user || !pass) return null;
  const port = Number(env.SMTP_PORT?.trim() || 465);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  // Mailbox providers such as GoDaddy only send as the signed-in mailbox, so that is the default sender.
  return { host, port, user, pass, from: env.CONTACT_FROM_EMAIL?.trim() || `${DEFAULT_APP_NAME} <${user}>` };
}

/** The From header under the app's current name (Platform admin › Branding). Until it is renamed, exactly what was configured. */
export function fromNamed(smtp: SmtpConfig, name: string): string | { name: string; address: string } {
  return name === DEFAULT_APP_NAME ? smtp.from : { name, address: /<([^<>]+)>\s*$/.exec(smtp.from)?.[1] ?? smtp.from };
}

/** The app's own address for a link in an email, or "" when it isn't known. */
export function appOrigin(env: Env): string {
  return env.WONDERCREATOR_APP_ORIGIN || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
}

export interface MailResult {
  attempted: boolean;
  sent: boolean;
  recipients: string[];
  reason?: string;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1"]);
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

/**
 * The operator's mailbox as a transport (shared with Send to Kindle, `books/kindle-mail.ts`). `socketTimeout` is how long
 * the connection may sit silent; a large attachment needs longer than a short note.
 */
export function smtpTransport(smtp: SmtpConfig, socketTimeout = 10_000) {
  const secure = smtp.port === 465;
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure,
    // Never send the mailbox password in the clear: anything other than implicit TLS must upgrade with STARTTLS.
    // Only a loopback server (local testing) may skip it.
    requireTLS: !secure && !LOOPBACK.has(smtp.host),
    ignoreTLS: !secure && LOOPBACK.has(smtp.host),
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout,
  });
}

export async function mailContactMessage(m: ContactMessage, env: Env = process.env): Promise<MailResult> {
  const own = contactRecipients(env);
  if (!own.length) return { attempted: false, sent: false, recipients: [], reason: "no inbox configured" };

  const smtp = smtpConfig(env);
  if (!smtp) {
    // No mailbox connected: say so honestly. The sender's name, address and words stay out of the logs.
    console.info("[contact] not emailed (SMTP_HOST, SMTP_USER and SMTP_PASS not all set)", { recipients: own.length, topic: m.topic });
    return { attempted: true, sent: false, recipients: own, reason: "no mailbox connected" };
  }
  const recipients = await ownerRecipients(m.id, own, env);
  if (!recipients) return { attempted: false, sent: false, recipients: [], reason: "switched off in the WonderApps portal" };

  const brand = await mailBrand();
  const transport = smtpTransport(smtp);
  try {
    await transport.sendMail({
      from: fromNamed(smtp, brand.name),
      to: recipients,
      replyTo: m.email,
      // One line each: a name or address can't add headers.
      subject: `[${brand.name} contact] ${oneLine(m.topic)} — ${oneLine(m.name)}`.slice(0, 200),
      ...mailLayout(
        {
          title: m.title ?? "A message from the Contact page",
          facts: [["From", `${oneLine(m.name)} <${m.email}>`], ["Topic", oneLine(m.topic)], m.page ? ["Sent from", oneLine(m.page)] : null],
          quote: m.message,
          note: `Reply to this email to answer ${m.email}.`,
        },
        appOrigin(env),
        brand,
      ),
    });
    return { attempted: true, sent: true, recipients };
  } catch (e) {
    // The provider's error (e.g. "535 Authentication failed") says what to fix; it never contains the password.
    log("error", "mail.failed", { error: e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300) });
    return { attempted: true, sent: false, recipients, reason: "send failed" };
  } finally {
    transport.close();
  }
}
