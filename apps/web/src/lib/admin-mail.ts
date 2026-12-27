import "server-only";
import { randomUUID } from "node:crypto";
import { log } from "@wonder/core";
import { appOrigin, contactRecipients, fromNamed, parseEmailList, smtpConfig, smtpTransport } from "./contact-mail";
import { mailBrand } from "./mail-brand";
import { mailLayout, type MailBody } from "./mail-layout";
import { ownerRecipients, type OwnerEmailId } from "./owner-emails";

export { appOrigin };

/** Emails to the people who run Wonder Creator (App errors, reports, privacy requests), and the one way the app sends a short note. */
type Env = Record<string, string | undefined>;

/** Who is told unless the WonderApps portal says otherwise (`sendOwnerMail`): the platform administrators, else whoever gets Contact messages. */
export function alertRecipients(env: Env): string[] {
  const admins = parseEmailList(env.WONDERCREATOR_PLATFORM_ADMIN_EMAILS);
  return admins.length ? admins : contactRecipients(env);
}

/** Whether an alert would be emailed: a mailbox is connected and there is someone to tell. */
export function alertsByEmail(env: Env): boolean {
  return !!smtpConfig(env) && alertRecipients(env).length > 0;
}

/** The last words of every email to an administrator. */
export const FOR_ADMINS = { text: "You’re getting this because you look after Wonder Creator." };

/** Sends one email, in the shared look (`mail-layout.ts`), from the connected mailbox; false when it isn't connected or didn't send. Never throws.
 * `X-Entity-Ref-ID` asks Gmail to keep emails with one subject apart, because it folds away a repeat (docs/emails.md). */
export async function sendAppMail(env: Env, to: string[], subject: string, body: MailBody, onFailure: (error: string) => void, headers?: Record<string, string>): Promise<boolean> {
  const smtp = smtpConfig(env);
  if (!smtp || !to.length) return false;
  const brand = await mailBrand();
  const transport = smtpTransport(smtp);
  try {
    await transport.sendMail({ from: fromNamed(smtp, brand.name), to, subject: `[${brand.name}] ${subject.replace(/[\r\n]+/g, " ")}`.slice(0, 200), ...mailLayout(body, appOrigin(env), brand), headers: { "X-Entity-Ref-ID": randomUUID(), ...headers } });
    return true;
  } catch (e) {
    onFailure(e instanceof Error ? e.message.slice(0, 200) : "unknown");
    return false;
  } finally {
    transport.close();
  }
}

/** Sends one email to the people who run the app, at the addresses set for it in the WonderApps portal (owner-emails.ts). True when it went out, or
 * is switched off there: nothing is left to do. */
export async function sendOwnerMail(id: OwnerEmailId, env: Env, subject: string, body: MailBody, onFailure: (error: string) => void): Promise<boolean> {
  if (!smtpConfig(env)) return false;
  const to = await ownerRecipients(id, alertRecipients(env), env);
  return to === null || sendAppMail(env, to, subject, body, onFailure);
}

/** A failed alert is itself something to act on (it shows in App errors). */
export const mailFailed = (error: string) => log("error", "mail.failed", { error });
