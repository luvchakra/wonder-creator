import "server-only";
import { DomainError, fromDbError, isDomainError, log } from "@wonder/core";
import type { Db } from "@wonder/db";
import { report, type ReportContext } from "@wonder/creator-huddle";
import { after } from "next/server";
import { z } from "zod";
import { auditAdmin } from "../admin-audit";
import { alertRecipients, FOR_ADMINS, mailFailed, sendAppMail } from "../admin-mail";
import { checkBudget } from "../api";
import { platformEnv } from "../platform-connections";
import { REMOVABLE, REPORT_ABOUT, REPORT_ACTIONS, REPORT_REASON_LABEL, type ReportAction, type ReportStatus } from "./options";

/**
 * Reports about people and posts (docs/moderation.md). Filing is the reporter's own insert (row-level security); reading
 * and acting are for platform administrators only: the caller has checked (`platformAdminEmail`), and passes the service client.
 */

/** Saves a report as the reporter, then tells the administrators after the response. The email never carries anyone's words. */
export async function fileReport(db: Db, creatorId: string, contextType: ReportContext, contextId: string, raw: unknown): Promise<void> {
  await report(db, creatorId, contextType, contextId, raw);
  const reason = REPORT_REASON_LABEL[(raw as { reason: string }).reason] ?? "Something else";
  after(async () => {
    try {
      // Every report is on the page; only the emails are capped, so nobody can flood the mailbox.
      await checkBudget(`report-mail:${creatorId}`, 5);
      await checkBudget("report-mail", 30);
      const env = await platformEnv();
      await sendAppMail(
        env,
        alertRecipients(env),
        `New report: ${reason}`,
        { title: `Someone reported a ${REPORT_ABOUT[contextType]}`, facts: [["Reason", reason]], action: { label: "Open Platform admin › Reports", path: "/admin/reports" }, footer: FOR_ADMINS },
        mailFailed,
      );
    } catch (e) {
      log("warn", "reports.mail_skipped", { code: isDomainError(e) ? e.code : "internal" });
    }
  });
}

type Person = { id: string; name: string; handle: string | null };
export interface ReportItem {
  id: string;
  about: string;
  reason: string;
  details: string | null;
  status: ReportStatus;
  createdAt: string;
  reporter: Person | null;
  /** Who wrote it, from the item itself; for a person or a Huddle, whoever the reporter named. */
  person: Person | null;
  /** The reported item as it stands now; null when it no longer exists, or was never something to show. */
  content: { title: string | null; text: string; removed: boolean; pictures: Array<{ url: string; title: string }>; attached: string[] } | null;
  canRemove: boolean;
  canRestore: boolean;
  /** Something that could be shown, but isn't there any more. */
  gone: boolean;
}

type Found = { creatorId: string; title: string | null; text: string; removed: boolean; materials: string[]; creations: string[] };
const attached = (type: string | null, id: string | null) => ({ materials: type === "material" && id ? [id] : [], creations: type === "creation" && id ? [id] : [] });

async function rowsOf<T>(q: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw fromDbError(error as Parameters<typeof fromDbError>[0]);
  return data ?? [];
}

/** The reported items themselves, one query per kind. */
async function findContent(service: Db, reports: Array<{ context_type: string; context_id: string | null }>): Promise<Map<string, Found>> {
  const ids = (t: string) => [...new Set(reports.filter((r) => r.context_type === t && r.context_id).map((r) => r.context_id!))];
  const [conv, reply, post, postReply] = [ids("open_conversation"), ids("open_conversation_reply"), ids("scrapbook_post"), ids("scrapbook_reply")];
  const out = new Map<string, Found>();
  await Promise.all([
    conv.length
      ? rowsOf(service.from("open_conversations").select("id, creator_id, title, body, removed_at, source_entity_type, source_entity_id").in("id", conv)).then((rows) =>
          rows.forEach((c) => out.set(c.id, { creatorId: c.creator_id, title: c.title, text: c.body ?? "", removed: !!c.removed_at, ...attached(c.source_entity_type, c.source_entity_id) })),
        )
      : null,
    reply.length
      ? rowsOf(service.from("open_conversation_replies").select("id, creator_id, body, removed_at, deleted_at, attachment_type, attachment_entity_id").in("id", reply)).then((rows) =>
          // Deleted by its writer counts as gone.
          rows.filter((r) => !r.deleted_at).forEach((r) => out.set(r.id, { creatorId: r.creator_id, title: null, text: r.body, removed: !!r.removed_at, ...attached(r.attachment_type, r.attachment_entity_id) })),
        )
      : null,
    post.length
      ? rowsOf(service.from("scrapbook_posts").select("id, creator_id, body, scrapbook_attachments(material_id, artifact_id, position)").in("id", post)).then((rows) =>
          rows.forEach((p) => {
            const a = [...p.scrapbook_attachments].sort((x, y) => x.position - y.position);
            out.set(p.id, { creatorId: p.creator_id, title: null, text: p.body, removed: false, materials: a.flatMap((x) => x.material_id ?? []), creations: a.flatMap((x) => x.artifact_id ?? []) });
          }),
        )
      : null,
    postReply.length
      ? rowsOf(service.from("scrapbook_replies").select("id, creator_id, body").in("id", postReply)).then((rows) =>
          rows.forEach((r) => out.set(r.id, { creatorId: r.creator_id, title: null, text: r.body, removed: false, materials: [], creations: [] })),
        )
      : null,
  ]);
  return out;
}

export async function reports(service: Db, settled: boolean, page = 0, limit = 30): Promise<{ items: ReportItem[]; more: boolean }> {
  const { data, error } = await service
    .from("moderation_reports")
    .select("id, reporter_creator_id, reported_creator_id, context_type, context_id, reason, details, status, created_at")
    .in("status", settled ? ["actioned", "dismissed"] : ["open", "reviewing"])
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(page * limit, page * limit + limit);
  if (error) throw fromDbError(error);
  const rows = data.slice(0, limit);
  const content = await findContent(service, rows);
  const found = [...content.values()];
  const unique = (xs: Array<string | null | undefined>) => [...new Set(xs.filter((x): x is string => !!x))];
  // A profile report's subject is the profile itself.
  const personOf = (r: (typeof rows)[number]) => content.get(r.context_id ?? "")?.creatorId ?? (r.context_type === "profile" ? r.context_id : r.reported_creator_id);
  const [creatorIds, materialIds, creationIds] = [unique(rows.flatMap((r) => [r.reporter_creator_id, personOf(r)])), unique(found.flatMap((f) => f.materials)), unique(found.flatMap((f) => f.creations))];
  const [people, materials, creations] = await Promise.all([
    creatorIds.length ? rowsOf(service.from("creators").select("id, display_name, handle").in("id", creatorIds)) : [],
    materialIds.length ? rowsOf(service.from("creative_materials").select("id, title, text_content, storage_objects(bucket, path, mime_type, security_status)").in("id", materialIds)) : [],
    creationIds.length ? rowsOf(service.from("artifacts").select("id, title").in("id", creationIds)) : [],
  ]);
  const pictures = materials.filter((m) => m.storage_objects?.security_status === "clean" && m.storage_objects.mime_type?.startsWith("image/"));
  const signed = pictures.length ? ((await service.storage.from("creator-media").createSignedUrls(pictures.map((m) => m.storage_objects!.path), 3600)).data ?? []) : [];
  const urls = new Map(signed.flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl] as const] : [])));
  const person = new Map(people.map((p) => [p.id, { id: p.id, name: p.display_name || "A creator", handle: p.handle }]));
  const material = new Map(materials.map((m) => [m.id, { title: m.title || m.text_content?.slice(0, 80) || "Untitled", url: urls.get(m.storage_objects?.path ?? "") }]));
  const creation = new Map(creations.map((c) => [c.id, c.title || "Untitled"]));

  return {
    more: data.length > limit,
    items: rows.map((r) => {
      const c = content.get(r.context_id ?? "") ?? null;
      const removable = REMOVABLE[r.context_type];
      const open = r.status === "open" || r.status === "reviewing";
      const mats = (c?.materials ?? []).flatMap((id) => material.get(id) ?? []);
      return {
        id: r.id,
        about: r.context_type,
        reason: r.reason,
        details: r.details,
        status: r.status as ReportStatus,
        createdAt: r.created_at,
        reporter: person.get(r.reporter_creator_id) ?? null,
        person: person.get(personOf(r) ?? "") ?? null,
        content: c && {
          title: c.title,
          text: c.text,
          removed: c.removed,
          pictures: mats.flatMap((m) => (m.url ? [{ url: m.url, title: m.title }] : [])),
          attached: [...mats.filter((m) => !m.url).map((m) => m.title), ...c.creations.flatMap((id) => creation.get(id) ?? [])],
        },
        canRemove: open && !!removable && !!c && !c.removed,
        canRestore: !open && !!removable?.undo && !!c?.removed,
        gone: !!removable && !c,
      };
    }),
  };
}

export const reportActionSchema = z.object({ action: z.enum(REPORT_ACTIONS, { error: "Choose what to do." }) });

/** Takes the item down, or puts it back; false when it isn't there. */
async function setRemoved(service: Db, type: string, id: string, remove: boolean): Promise<boolean> {
  const at = remove ? new Date().toISOString() : null;
  const res =
    type === "open_conversation"
      ? await service.from("open_conversations").update({ removed_at: at, removed_reason: null }).eq("id", id).select("id")
      : type === "open_conversation_reply"
        ? await service.from("open_conversation_replies").update({ removed_at: at }).eq("id", id).is("deleted_at", null).select("id")
        : await service.from(type === "scrapbook_post" ? "scrapbook_posts" : "scrapbook_replies").delete().eq("id", id).select("id");
  if (res.error) throw fromDbError(res.error);
  return res.data.length > 0;
}

/**
 * Settles a report, with an audit entry. Removing an item settles every open report about it, since they asked for the
 * same thing. Putting one back leaves its reports settled, as "no action needed".
 */
export async function actOnReport(service: Db, adminCreatorId: string, id: string, action: ReportAction): Promise<void> {
  const { data: r, error } = await service.from("moderation_reports").select("id, context_type, context_id, status").eq("id", id).maybeSingle();
  if (error) throw fromDbError(error);
  if (!r) throw new DomainError("not_found", "We couldn't find that report.");
  const open = r.status === "open" || r.status === "reviewing";
  if (open === (action === "restore")) throw new DomainError("conflict", "This report has already been dealt with. Reload to see where it stands.");

  const onItem = action === "remove" || action === "restore";
  if (onItem) {
    const rule = REMOVABLE[r.context_type];
    if (!rule || !r.context_id || (action === "restore" && !rule.undo)) throw new DomainError("validation", "That can't be done for this report.");
    if (!(await setRemoved(service, r.context_type, r.context_id, action === "remove"))) throw new DomainError("not_found", "It isn't there any more. Its writer may have deleted it.");
  }

  const status: ReportStatus = action === "remove" || action === "handled" ? "actioned" : "dismissed";
  const update = service.from("moderation_reports").update({ status });
  const saved = await (onItem
    ? update.eq("context_type", r.context_type).eq("context_id", r.context_id!).in("status", action === "remove" ? ["open", "reviewing"] : ["actioned"])
    : update.eq("id", id).in("status", ["open", "reviewing"])
  ).select("id");
  if (saved.error) throw fromDbError(saved.error);
  await auditAdmin(service, adminCreatorId, `admin.report_${action}`, r.context_type, r.context_id ?? r.id, { report: r.id, from: r.status, to: status });
}

/** How many wait for an administrator, for Settings. */
export async function openReportCount(service: Db): Promise<number> {
  const { count } = await service.from("moderation_reports").select("id", { count: "exact", head: true }).in("status", ["open", "reviewing"]);
  return count ?? 0;
}

