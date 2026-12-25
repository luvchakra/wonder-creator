import "server-only";
import { log } from "@wonder/core";
import { contactRecipients, parseEmailList, smtpConfig, smtpTransport } from "./contact-mail";

/** Emails to the people who run Wonder Creator (App errors, reports, privacy requests), and the one way the app sends a short note. */
type Env = Record<string, string | undefined>;

/** Who is told: the platform administrators, else whoever gets Contact messages. */
export function alertRecipients(env: Env): string[] {
  const admins = parseEmailList(env.WONDERCREATOR_PLATFORM_ADMIN_EMAILS);
  return admins.length ? admins : contactRecipients(env);
}

/** Whether an alert would be emailed: a mailbox is connected and there is someone to tell. */
export function alertsByEmail(env: Env): boolean {
  return !!smtpConfig(env) && alertRecipients(env).length > 0;
}

/** The app's own address for a link in an email, or "" when it isn't known. */
export function appOrigin(env: Env): string {
  return env.WONDERCREATOR_APP_ORIGIN || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
}

/** Where to go in the app, with its link when the address is known. */
export function whereTo(env: Env, label: string, path: string): string {
  const origin = appOrigin(env);
  return `${label}${origin ? `: ${origin}${path}` : "."}`;
}

/** Sends one plain-text email from the connected mailbox; false when it isn't connected or didn't send. Never throws. */
export async function sendAppMail(env: Env, to: string[], subject: string, lines: Array<string | null>, onFailure: (error: string) => void, headers?: Record<string, string>): Promise<boolean> {
  const smtp = smtpConfig(env);
  if (!smtp || !to.length) return false;
  const transport = smtpTransport(smtp);
  try {
    await transport.sendMail({ from: smtp.from, to, subject: `[Wonder Creator] ${subject.replace(/[\r\n]+/g, " ")}`.slice(0, 200), text: lines.filter((l) => l !== null).join("\n"), headers });
    return true;
  } catch (e) {
    onFailure(e instanceof Error ? e.message.slice(0, 200) : "unknown");
    return false;
  } finally {
    transport.close();
  }
}

/** A failed alert is itself something to act on (it shows in App errors). */
export const mailFailed = (error: string) => log("error", "mail.failed", { error });
