import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { DomainError, log } from "@wonder/core";
import { z } from "zod";
import { mailFailed, sendAppMail } from "./admin-mail";
import { parseEmailList, smtpConfig } from "./contact-mail";
import type { MailBody } from "./mail-layout";
import { platformEnv } from "./platform-connections";
import { SIGN_IN_MAILS, signInMail } from "./sign-in-mail";

/**
 * Sign-up, password reset and email change messages (CREATOR-83, docs/sign-in-emails.md). Supabase keeps the accounts and
 * makes the links; its Send Email Hook hands each email over (`app.send_auth_email`, migration …128) to be written in the app's
 * own look and sent from its mailbox.
 *
 * The database signs what it sends (Standard Webhooks). Anything unsigned is refused: a caller could otherwise send mail from our
 * mailbox. The test site has no mailbox, so its Supabase hands its emails to the live site too, signed with a secret of its
 * own; those link only to the test site and go only to the platform administrators' own mailboxes.
 */
export const TEST_SITE = "https://wonder-creator-test.vercel.app";
export type AuthMailSite = "live" | "test";

const TOLERANCE_S = 300;

/** Whether the holder of `secret` signed this in the last five minutes. */
export function signedBy(secret: string | undefined, headers: Headers, body: string, now = Date.now()): boolean {
  const key = Buffer.from(secret?.replace(/^v1,/, "").replace(/^whsec_/, "") ?? "", "base64");
  const id = headers.get("webhook-id");
  const at = headers.get("webhook-timestamp");
  const given = headers.get("webhook-signature");
  if (key.length < 24 || !id || !at || !given || !(Math.abs(now / 1000 - Number(at)) <= TOLERANCE_S)) return false;
  const expected = createHmac("sha256", key).update(`${id}.${at}.${body}`).digest();
  return given.split(" ").some((one) => {
    const [version, signature] = one.split(",");
    const bytes = Buffer.from(signature ?? "", "base64");
    return version === "v1" && bytes.length === expected.length && timingSafeEqual(bytes, expected);
  });
}

/** Whose Supabase sent this, or null when neither did. */
export function siteThatSigned(headers: Headers, body: string, env: Record<string, string | undefined> = process.env): AuthMailSite | null {
  if (signedBy(env.WONDERCREATOR_AUTH_EMAIL_SECRET, headers, body)) return "live";
  if (signedBy(env.WONDERCREATOR_AUTH_EMAIL_SECRET_TEST, headers, body)) return "test";
  return null;
}

const token = z.string().regex(/^[\w-]{16,200}$/);
export const authMailSchema = z.object({
  user: z.object({ email: z.string().max(320).nullish().transform((e) => e ?? ""), new_email: z.string().max(320).nullish() }),
  email_data: z.object({ email_action_type: z.string().max(60), token_hash: token, token_hash_new: token.or(z.literal("")).nullish() }),
});
export type AuthMail = z.infer<typeof authMailSchema>;

/** The emails one request needs: one, or for a new address one to each. Null for a kind the app doesn't write. */
export function authMails({ user, email_data: d }: AuthMail): Array<{ to: string; subject: string; body: MailBody }> | null {
  const kind = SIGN_IN_MAILS.find((k) => k === d.email_action_type);
  if (!kind) return null;
  const next = user.new_email ?? "";
  const write = (to: string, hash: string) => {
    const { subject, body } = signInMail(kind, { token: hash, from: user.email, to: next });
    // Different every time, or Gmail folds a repeat away with its button (docs/emails.md). Too few characters to be any use.
    return { to, subject: `${subject} (request ${hash.replace(/^pkce_/, "").slice(8, 12)})`, body };
  };
  if (kind !== "email_change") return user.email ? [write(user.email, d.token_hash)] : null;
  if (!next) return null;
  // Supabase's names run backwards: `token_hash_new` is for the current address, `token_hash` for the new one.
  return [...(d.token_hash_new && user.email ? [write(user.email, d.token_hash_new)] : []), write(next, d.token_hash)];
}

/** The mailbox behind an address: "me+test@x" is read at "me@x". */
const mailbox = (email: string) => email.trim().toLowerCase().replace(/\+[^@]*(?=@)/, "");

/** Sends what Supabase asked for. Resolves to whether every email went out; throws when there is nothing it could send. */
export async function sendAuthMail(asked: AuthMail, site: AuthMailSite): Promise<boolean> {
  const env = await platformEnv();
  const mails = authMails(asked);
  if (!mails) {
    log("warn", "auth_mail.unknown_kind", { kind: asked.email_data.email_action_type });
    throw new DomainError("validation", "That kind of email isn't sent from here.");
  }
  // An error, not "not connected": somebody is waiting for this email, and the administrators must hear of it.
  if (!smtpConfig(env)) throw new DomainError("internal", "The outgoing mailbox isn't connected.");
  if (site === "test") {
    const ours = new Set(parseEmailList(env.WONDERCREATOR_PLATFORM_ADMIN_EMAILS).map(mailbox));
    if (!mails.every((m) => ours.has(mailbox(m.to)))) throw new DomainError("forbidden", "The test site only emails its own team.");
  }
  const from = site === "test" ? { ...env, WONDERCREATOR_APP_ORIGIN: TEST_SITE } : env;
  const sent = await Promise.all(
    mails.map(async (m) => {
      const send = (onFailure: (e: string) => void) => sendAppMail(from, [m.to], site === "test" ? `Test site: ${m.subject}` : m.subject, m.body, onFailure);
      // Once more after a failure: this link may be the only way into the account.
      return (await send((error) => log("warn", "auth_mail.retrying", { error }))) || send(mailFailed);
    }),
  );
  return sent.every(Boolean);
}
