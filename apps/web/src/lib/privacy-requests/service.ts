import "server-only";
import { DomainError, fromDbError, isDomainError, log } from "@wonder/core";
import { filePrivacyRequest } from "@wonder/creator-identity";
import { REQUEST_LABEL, type PrivacyRequestKind, type REQUEST_STATUS_LABEL } from "@wonder/creator-identity/privacy-options";
import type { Db } from "@wonder/db";
import { after } from "next/server";
import { z } from "zod";
import { auditAdmin } from "../admin-audit";
import { alertRecipients, FOR_ADMINS, mailFailed, sendAppMail } from "../admin-mail";
import { checkBudget } from "../api";
import { platformEnv } from "../platform-connections";

/**
 * Privacy requests, from filing to answer (docs/compliance/privacy.md). Reading and answering are for platform
 * administrators only: the caller has checked (`platformAdminEmail`), and passes the service client.
 */
export type RequestStatus = keyof typeof REQUEST_STATUS_LABEL;

const OPEN = ["received", "in_progress"];
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const OPEN_PAGE = { label: "Open Platform admin › Privacy requests", path: "/admin/privacy-requests" };

/** Saves the request as its creator, then tells the administrators after the response. What they wrote stays in the app. */
export async function filePrivacyRequestAndTell(db: Db, creatorId: string, raw: unknown) {
  const saved = await filePrivacyRequest(db, creatorId, raw);
  after(async () => {
    try {
      await checkBudget(`privacy-mail:${creatorId}`, 5);
      const env = await platformEnv();
      await sendAppMail(
        env,
        alertRecipients(env),
        `Privacy request to answer by ${day(saved.due_at)}`,
        { title: "Someone made a privacy request", facts: [["What they asked", REQUEST_LABEL[saved.kind as PrivacyRequestKind]], ["Answer by", day(saved.due_at)]], action: OPEN_PAGE, footer: FOR_ADMINS },
        mailFailed,
      );
    } catch (e) {
      log("warn", "privacy_requests.mail_skipped", { code: isDomainError(e) ? e.code : "internal" });
    }
  });
  return saved;
}

export interface PrivacyRequestItem {
  id: string;
  kind: PrivacyRequestKind;
  details: string;
  status: RequestStatus;
  response: string | null;
  dueAt: string;
  createdAt: string;
  closedAt: string | null;
  overdue: boolean;
  /** Null once their account is deleted. */
  from: { name: string; handle: string | null } | null;
}

/** Open ones by what's due first; closed ones by what closed last. */
export async function privacyRequests(service: Db, closed: boolean, page = 0, limit = 30): Promise<{ items: PrivacyRequestItem[]; more: boolean }> {
  const { data, error } = await service
    .from("privacy_requests")
    .select("id, kind, details, status, response, due_at, created_at, closed_at, creators(display_name, handle)")
    .in("status", closed ? ["completed", "rejected"] : OPEN)
    .order(closed ? "closed_at" : "due_at", { ascending: !closed })
    .order("id")
    .range(page * limit, page * limit + limit);
  if (error) throw fromDbError(error);
  return {
    more: data.length > limit,
    items: data.slice(0, limit).map((r) => ({
      id: r.id,
      kind: r.kind as PrivacyRequestKind,
      details: r.details,
      status: r.status as RequestStatus,
      response: r.response,
      dueAt: r.due_at,
      createdAt: r.created_at,
      closedAt: r.closed_at,
      overdue: !closed && Date.parse(r.due_at) < Date.now(),
      from: r.creators ? { name: r.creators.display_name || "A creator", handle: r.creators.handle } : null,
    })),
  };
}

export const answerSchema = z.discriminatedUnion(
  "status",
  [
    z.object({ status: z.literal("in_progress") }),
    z.object({ status: z.enum(["completed", "rejected"]), response: z.string({ error: "Write your answer first." }).trim().min(5, "Write your answer first.").max(4000, "That’s longer than an answer can be (4,000 characters).") }),
  ],
  { error: "Choose where it stands." },
);

/**
 * Starts or answers a request. An answer is final: it is the evidence that the request was handled, so a closed one can't be
 * rewritten. The person sees it in Settings, and is emailed that it's there (`emailed`), never what it says.
 */
export async function answerPrivacyRequest(service: Db, adminCreatorId: string, id: string, v: z.infer<typeof answerSchema>): Promise<{ status: RequestStatus; emailed: boolean }> {
  const { data, error } = await service
    .from("privacy_requests")
    .update(v.status === "in_progress" ? { status: v.status } : { status: v.status, response: v.response })
    .eq("id", id)
    .in("status", OPEN)
    .select("id, kind, creators(user_id)")
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) {
    const { data: there } = await service.from("privacy_requests").select("id").eq("id", id).maybeSingle();
    throw there ? new DomainError("conflict", "This request has already been answered.") : new DomainError("not_found", "We couldn't find that request.");
  }
  await auditAdmin(service, adminCreatorId, "admin.privacy_request", "privacy_request", id, { kind: data.kind, to: v.status });
  if (v.status === "in_progress" || !data.creators) return { status: v.status, emailed: false };
  const { data: account } = await service.auth.admin.getUserById(data.creators.user_id);
  const env = await platformEnv();
  const emailed = await sendAppMail(
    env,
    account.user?.email ? [account.user.email] : [],
    "Your privacy request has an answer",
    { title: "We’ve answered your privacy request", lines: ["The answer is in Settings › Privacy & Security, where only you can read it."], action: { label: "Sign in to read it", path: "/settings?section=privacy" } },
    mailFailed,
  );
  return { status: v.status, emailed };
}

/** How many wait for an administrator, for Settings. */
export async function openPrivacyRequestCount(service: Db): Promise<number> {
  const { count } = await service.from("privacy_requests").select("id", { count: "exact", head: true }).in("status", OPEN);
  return count ?? 0;
}

/** Once a day (the job worker): the administrators are reminded of requests due within a week, or late. */
export async function remindOfDueRequests(service: Db, now = Date.now()): Promise<number> {
  const { data, error } = await service.from("privacy_requests").select("due_at").in("status", OPEN).lt("due_at", new Date(now + 7 * 86_400_000).toISOString()).order("due_at").limit(100);
  if (error) {
    log("error", "jobs.privacy_reminder_failed", { code: error.code });
    return 0;
  }
  if (!data.length) return 0;
  const late = data.filter((r) => Date.parse(r.due_at) < now).length;
  const env = await platformEnv();
  await sendAppMail(
    env,
    alertRecipients(env),
    late ? "Privacy requests are late" : "Privacy requests are due soon",
    {
      title: late ? "Privacy requests are late" : "Privacy requests are due soon",
      lines: [`Waiting for an answer: ${data.length} due within a week${late ? `, ${late} of them already late` : ""}.`, `The first is due ${day(data[0]!.due_at)}.`],
      action: OPEN_PAGE,
      note: "You get this once a day until they’re answered.",
      footer: FOR_ADMINS,
    },
    mailFailed,
  );
  return data.length;
}
