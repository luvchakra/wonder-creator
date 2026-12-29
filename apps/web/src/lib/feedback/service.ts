import "server-only";
import { DomainError, fromDbError } from "@wonder/core";
import type { Db } from "@wonder/db";
import { z } from "zod";
import { FEEDBACK_KINDS, FEEDBACK_MAX, FEEDBACK_MIN, FEEDBACK_STATUSES, cleanMessage, feedbackPage, visibleLength, type FeedbackItem, type FeedbackKind, type FeedbackStatus } from "./options";

/** Feedback on Wonder Creator (docs/feedback.md). */

export const feedbackSchema = z.object({
  clientId: z.string().uuid(),
  kind: z.enum(FEEDBACK_KINDS, { error: "Choose what it’s about." }),
  message: z
    .string({ error: "Write a few words first." })
    .transform(cleanMessage)
    .refine((m) => visibleLength(m) >= FEEDBACK_MIN, "Say a little more, so we can act on it.")
    .refine((m) => m.length <= FEEDBACK_MAX, "That’s longer than we can take in one go (4,000 characters)."),
  // Where they were is a help, never a reason to refuse their words: anything that isn't a page of this app is dropped.
  page: z.unknown().optional().transform(feedbackPage),
});
export type NewFeedback = z.infer<typeof feedbackSchema>;

const COLUMNS = "id, kind, message, page, status, created_at";
type Row = { id: string; kind: string; message: string; page: string | null; status: string; created_at: string };
const item = (r: Row): FeedbackItem => ({ id: r.id, kind: r.kind as FeedbackKind, message: r.message, page: r.page, status: r.status as FeedbackStatus, createdAt: r.created_at });

/** Saves it as the creator (row-level security applies). The same `clientId` again returns the one already saved. */
export async function saveFeedback(db: Db, creatorId: string, f: NewFeedback): Promise<{ item: FeedbackItem; created: boolean }> {
  const saved = await db.from("app_feedback").insert({ creator_id: creatorId, client_id: f.clientId, kind: f.kind, message: f.message, page: f.page }).select(COLUMNS).single();
  if (!saved.error) return { item: item(saved.data), created: true };
  if (saved.error.code !== "23505") throw fromDbError(saved.error);
  const existing = await db.from("app_feedback").select(COLUMNS).eq("creator_id", creatorId).eq("client_id", f.clientId).single();
  if (existing.error) throw fromDbError(existing.error);
  return { item: item(existing.data), created: false };
}

/** What this creator has sent, newest first. */
export async function myFeedback(db: Db, creatorId: string, limit = 20): Promise<FeedbackItem[]> {
  const { data, error } = await db.from("app_feedback").select(COLUMNS).eq("creator_id", creatorId).order("created_at", { ascending: false }).limit(limit);
  if (error) throw fromDbError(error);
  return data.map(item);
}

export interface InboxItem extends FeedbackItem {
  from: { name: string; handle: string | null };
  /** Its number in the WonderApps ticket system, once it has one. */
  ticket: string | null;
}
export interface InboxQuery {
  /** One message: where a customer ticket's link leads. */
  id: string | null;
  kind: FeedbackKind | null;
  status: FeedbackStatus | null;
  before: string | null;
}

const CURSOR = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00:00))_([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The inbox's filters from its address. Anything unknown is "no filter", never an error and never passed to the database. */
export function inboxQuery(sp: Record<string, string | string[] | undefined>): InboxQuery {
  const cursor = typeof sp.before === "string" ? CURSOR.exec(sp.before) : null;
  return {
    id: typeof sp.id === "string" && UUID.test(sp.id) ? sp.id : null,
    kind: FEEDBACK_KINDS.find((k) => k === sp.kind) ?? null,
    status: FEEDBACK_STATUSES.find((s) => s === sp.status) ?? null,
    before: cursor && !Number.isNaN(Date.parse(cursor[1]!)) ? cursor[0] : null,
  };
}

/** Everyone's feedback, for platform administrators only: the caller has checked (`platformAdminEmail`). Service client. */
export async function feedbackInbox(service: Db, q: InboxQuery, limit = 30): Promise<{ items: InboxItem[]; next: string | null }> {
  let query = service.from("app_feedback").select(`${COLUMNS}, ticket, creators!inner(display_name, handle)`);
  if (q.id) query = query.eq("id", q.id);
  if (q.kind) query = query.eq("kind", q.kind);
  if (q.status) query = query.eq("status", q.status);
  const cursor = q.before ? CURSOR.exec(q.before) : null;
  if (cursor) query = query.or(`created_at.lt."${cursor[1]}",and(created_at.eq."${cursor[1]}",id.lt.${cursor[2]})`);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  if (error) throw fromDbError(error);
  const rows = data.slice(0, limit);
  const last = rows.at(-1);
  return {
    items: rows.map((r) => ({ ...item(r), from: { name: r.creators.display_name || "A creator", handle: r.creators.handle }, ticket: r.ticket })),
    next: data.length > limit && last ? `${last.created_at}_${last.id}` : null,
  };
}

/** Feedback nobody has looked at yet. Same caller rule as the inbox. */
export async function newFeedbackCount(service: Db): Promise<number> {
  const { count } = await service.from("app_feedback").select("id", { count: "exact", head: true }).eq("status", "received");
  return count ?? 0;
}

export const feedbackStatusSchema = z.object({ status: z.enum(FEEDBACK_STATUSES, { error: "Choose where it stands." }) });

/** Says where a piece of feedback stands, with an audit entry. Same caller rule as the inbox. */
export async function setFeedbackStatus(service: Db, adminCreatorId: string, id: string, status: FeedbackStatus): Promise<FeedbackStatus> {
  const { data, error } = await service.rpc("app_feedback_set_status", { p_creator: adminCreatorId, p_id: id, p_status: status });
  if (error) throw fromDbError(error);
  if (!data?.[0]) throw new DomainError("not_found", "We couldn't find that feedback.");
  return data[0].status as FeedbackStatus;
}
