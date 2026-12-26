import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { DomainError, fromDbError, isDomainError, log } from "@wonder/core";
import type { Db } from "@wonder/db";
import { after } from "next/server";
import { appOrigin, mailFailed, sendAppMail } from "./admin-mail";
import { checkBudget } from "./api";
import { smtpConfig } from "./contact-mail";
import { audienceOf, flagsFor } from "./features";
import type { Flag } from "./flags";
import type { PeopleMailKind } from "./people-mail-options";
import { platformEnv } from "./platform-connections";
import { serviceClient, serviceConfigured } from "./supabase/service";

/**
 * Emails to creators about each other: direct messages, invitations and licence requests (docs/people-emails.md). They
 * go out after the response, from the connected mailbox, and say who and where, never what anyone wrote or titled. The
 * database decides whether one is due (`email_notice_claim`: the person's switches, blocks, already told, a daily cap).
 */

interface Notice {
  /** Who to tell, or how to find out once the response has gone. */
  to: readonly string[] | ((service: Db) => Promise<string[]>);
  from: string;
  kind: PeopleMailKind;
  /** What it's about, so the same thing isn't emailed twice: the thread for a message, else any stable name. */
  subject: string;
  /** What happened, after the person's name: "sent you a message". */
  did: string;
  /** The button's words and where they go. */
  open: string;
  path: string;
  /** The optional feature it opens: nobody is told about one that is switched off for them (docs/feature-flags.md). */
  feature?: Flag;
}

/** An open conversation marks a new message read within ten seconds; the wait leaves those people alone. */
export const MESSAGE_WAIT_MS = 30_000;

/** A name goes into someone else's inbox, so one that is long, or carries an address or a link, is left out. */
export function nameForMail(raw: string | null | undefined): string {
  const name = (raw ?? "").replace(/[\p{C}\p{Z}\s]+/gu, " ").trim();
  if (!name || /:\/\/|@|\bwww\b|[\p{L}\p{N}-]\.[\p{L}]{2,}/iu.test(name)) return "Another creator";
  return [...name].length > 60 ? `${[...name].slice(0, 59).join("")}…` : name;
}

const secret = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
/** Proves a turn-off link came from one of our emails: it works without signing in, for one person and one switch. */
export function turnOffToken(creatorId: string, kind: PeopleMailKind, key = secret()): string {
  if (!key) throw new DomainError("provider_unavailable", "Email links aren't available on this server.");
  return createHmac("sha256", key).update(`people-mail-off:${creatorId}:${kind}`).digest("base64url");
}
export function turnOffTokenValid(creatorId: string, kind: PeopleMailKind, token: string): boolean {
  if (!secret()) return false;
  const [a, b] = [Buffer.from(turnOffToken(creatorId, kind)), Buffer.from(token)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Tells each person by email once the response has gone. Nothing here can fail the action it is about. */
export function emailPeople(notice: Notice): void {
  after(() => deliver(notice));
}

async function deliver(n: Notice): Promise<void> {
  try {
    const env = await platformEnv();
    const origin = appOrigin(env);
    // Without a mailbox nothing is sent, and without the app's address there is nothing to open.
    if (!smtpConfig(env) || !origin || !serviceConfigured()) return;
    if (n.kind === "messages") await new Promise((r) => setTimeout(r, MESSAGE_WAIT_MS));
    const service = serviceClient();
    const people = typeof n.to === "function" ? await n.to(service) : n.to;
    for (const to of [...new Set(people)].filter((id) => id !== n.from).slice(0, 20)) await deliverOne(service, env, origin, n, to);
  } catch (e) {
    log("warn", "people_mail.skipped", { kind: n.kind, code: isDomainError(e) ? e.code : "internal" });
  }
}

async function deliverOne(service: Db, env: Record<string, string | undefined>, origin: string, n: Notice, to: string): Promise<void> {
  const claim = await service.rpc("email_notice_claim", { p_to: to, p_from: n.from, p_kind: n.kind, p_subject: n.subject });
  if (claim.error) throw fromDbError(claim.error);
  const due = claim.data?.[0];
  if (!due) return;
  const forget = () => service.from("email_notices").delete().eq("creator_id", to).eq("subject", `${n.kind}:${n.subject}`);
  try {
    // One person can't fill many inboxes, and the mailbox's own daily limit is kept for sign-in emails too.
    await checkBudget(`people-mail:${n.from}`, 30);
    await checkBudget("people-mail", 100);
  } catch (e) {
    await forget();
    throw e;
  }
  if (n.feature && !(await flagsFor(audienceOf(due.email)))[n.feature]) {
    await forget();
    return;
  }
  const query = new URLSearchParams({ c: to, k: n.kind, t: turnOffToken(to, n.kind) }).toString();
  const what = `${nameForMail(due.sender)} ${n.did}`;
  const sent = await sendAppMail(
    env,
    [due.email],
    what,
    {
      title: what,
      action: { label: n.open, path: n.path },
      footer: { text: n.kind === "messages" ? "Don’t want emails about messages?" : "Don’t want emails about invitations and licence requests?", link: { label: "Turn them off", path: `/email-off?${query}` } },
    },
    mailFailed,
    // Mail apps show their own Unsubscribe button from these (RFC 8058).
    { "List-Unsubscribe": `<${origin}/api/v1/email-preferences/off?${query}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  );
  if (!sent) await forget();
}

export type EmailPreferences = Record<PeopleMailKind, boolean>;

export async function emailPreferences(db: Db, creatorId: string): Promise<EmailPreferences> {
  const { data, error } = await db.from("email_preferences").select("messages, invitations").eq("creator_id", creatorId).maybeSingle();
  if (error) throw fromDbError(error);
  return { messages: data?.messages ?? true, invitations: data?.invitations ?? true };
}

/** Changes only the switches named; `db` is the creator's own client, or the service client for a checked email link. */
export async function setEmailPreferences(db: Db, creatorId: string, change: Partial<EmailPreferences>): Promise<EmailPreferences> {
  const { data, error } = await db
    .from("email_preferences")
    .upsert({ creator_id: creatorId, ...change, updated_at: new Date().toISOString() }, { onConflict: "creator_id" })
    .select("messages, invitations")
    .single();
  if (error) throw fromDbError(error);
  return data;
}

/** Notices only stop repeats; after 30 days they have done that (docs/compliance/privacy.md). */
export async function purgeEmailNotices(service: Db): Promise<void> {
  const { error } = await service.from("email_notices").delete().lt("sent_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
  if (error) log("error", "jobs.email_notices_failed", { code: error.code });
}

export function emailHuddleInvite(from: string, huddleId: string, to: string[]): void {
  if (to.length) emailPeople({ to, from, kind: "invitations", subject: `huddle:${huddleId}`, did: "invited you to a Huddle that's live now", open: "Join it", path: `/huddles/${huddleId}` });
}

/** People added to a Limited conversation. Only those the database let in: someone who can't be added isn't told. */
export function emailConversationInvites(from: string, conversationId: string, asked: string[]): void {
  if (!asked.length) return;
  const added = async (service: Db) => ((await service.from("open_conversation_invites").select("creator_id").eq("conversation_id", conversationId).in("creator_id", asked)).data ?? []).map((r) => r.creator_id);
  emailPeople({ to: added, from, kind: "invitations", subject: `conversation:${conversationId}`, did: "invited you to a conversation", open: "Read it and reply", path: `/pulse/conversations/${conversationId}` });
}
