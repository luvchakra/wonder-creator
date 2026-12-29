import "server-only";
import { log } from "@wonder/core";
import { z } from "zod";

/**
 * The emails the app sends to its owner, and who gets each one (docs/emails.md › Emails to the owner). The WonderApps portal
 * lists them, and the address typed there wins; this app's own setting is what's used whenever the portal doesn't answer.
 *
 * An address from here is only ever somewhere to send to. Who is an administrator never comes from the portal, and emails to
 * creators never ask it.
 */
type Env = Record<string, string | undefined>;

const PORTAL = "https://wonderapps.biz/api/app-emails";
const PORTAL_WAIT_MS = 4_000;

interface Listed {
  category: "accounts" | "reports" | "alerts" | "messages" | "signin";
  name: string;
  subject: string;
  about: string;
  often: string;
}

/** Emails whose address is typed in the portal. `own` is the setting used without it. */
export const OWNER_EMAILS = {
  "app-error": {
    category: "alerts",
    name: "App error",
    subject: "[Wonder Creator] Something a creator did failed: …",
    about: "Something in the app broke or stopped working; also the “Send a test alert” button.",
    often: "When something new breaks, then once a day while it goes on; ten an hour at most",
    own: "admins",
  },
  "account-email-failed": {
    category: "alerts",
    name: "An account email couldn’t be sent",
    subject: "[Wonder Creator] An account email couldn’t be sent",
    about: "A sign-up, password or email-change message didn’t go out after three tries, on the live or the test site.",
    often: "When it starts, then once a day while it goes on",
    own: "admins",
  },
  "new-report": {
    category: "reports",
    name: "New report",
    subject: "[Wonder Creator] New report: …",
    about: "Someone reported a person or a post.",
    often: "Each time; at most 5 an hour from one person and 30 an hour in all",
    own: "admins",
  },
  "privacy-request": {
    category: "reports",
    name: "New privacy request",
    subject: "[Wonder Creator] Privacy request to answer by …",
    about: "Someone asked to see, correct or erase their data.",
    often: "Each time someone makes one",
    own: "admins",
  },
  "privacy-request-due": {
    category: "reports",
    name: "Privacy requests due",
    subject: "[Wonder Creator] Privacy requests are due soon (or are late)",
    about: "A reminder of privacy requests still waiting for an answer.",
    often: "Once a day while one is due within a week or late",
    own: "admins",
  },
  "contact-message": {
    category: "messages",
    name: "Contact page message",
    subject: "[Wonder Creator contact] …",
    about: "Someone wrote to the team on the Contact page.",
    often: "Each time someone sends a message",
    own: "contact",
  },
  feedback: {
    category: "messages",
    name: "Feedback / complaints",
    subject: "[Wonder Creator contact] Feedback: … (or Complaint)",
    about: "A member sent feedback or a complaint from inside the app.",
    often: "Each time someone sends feedback or a complaint",
    own: "contact",
  },
} as const satisfies Record<string, Listed & { own: "admins" | "contact" }>;
export type OwnerEmailId = keyof typeof OWNER_EMAILS;

/** Emails the owner also gets whose address can't be typed in the portal. They never ask it. */
const FIXED_EMAILS: Array<Listed & { id: string; fixed: string }> = [
  {
    id: "account-emails",
    category: "signin",
    name: "Account emails",
    subject: "Confirm your email address, Reset your password, Your confirmation code, Your account has been deleted …",
    about: "Messages about your own account in the app.",
    often: "When you do one of these",
    fixed: "Goes to the address of the account",
  },
  {
    id: "test-email",
    category: "alerts",
    name: "Test email",
    subject: "Wonder Creator test email",
    about: "Checks that the app’s mailbox can send.",
    often: "When you press Send test email in Platform admin",
    fixed: "Goes to the address typed beside the button",
  },
];

/** Asks the portal something; null when it isn't set up, is slow, or answers anything but yes. Never throws, never logs the key. */
async function askPortal(env: Env, body: unknown): Promise<unknown> {
  const key = env.PORTAL_EMAIL_KEY?.trim();
  if (!key) return null;
  try {
    const res = await fetch(PORTAL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(PORTAL_WAIT_MS),
    });
    if (res.ok) return await res.json();
    log("warn", "owner_emails.portal_refused", { status: res.status });
  } catch (e) {
    // A warning, not an error: an error is itself emailed through here.
    log("warn", "owner_emails.portal_unreachable", { error: e instanceof Error ? e.name : "unknown" });
  }
  return null;
}

// Every address must be one: an answer that is partly wrong isn't followed at all.
const answerSchema = z.object({ ok: z.literal(true), to: z.array(z.email().max(254)).max(20) });

/**
 * Who gets this email now. Ask only when about to send: the portal counts each question as one email. `own` when the portal
 * doesn't give a proper answer; null when the owner switched this email off there.
 */
export async function ownerRecipients(id: OwnerEmailId, own: string[], env: Env): Promise<string[] | null> {
  const said = await askPortal(env, { send: id });
  if (said === null) return own;
  const answer = answerSchema.safeParse(said);
  if (!answer.success) {
    log("warn", "owner_emails.portal_answer_unclear", { id });
    return own;
  }
  return answer.data.to.length ? [...new Set(answer.data.to)] : null;
}

/** What the portal lists for this app. `to` is only where a new email starts; what is typed there wins. */
export function ownerEmailList(own: Record<"admins" | "contact", string[]>) {
  return [...Object.entries(OWNER_EMAILS).map(([id, { own: whose, ...listed }]) => ({ id, ...listed, to: own[whose] })), ...FIXED_EMAILS];
}

/** Sends the portal the list, once a day (the job worker). */
export async function publishOwnerEmails(own: Record<"admins" | "contact", string[]>, env: Env): Promise<void> {
  await askPortal(env, { emails: ownerEmailList(own) });
}
