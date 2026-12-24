import "server-only";
import { DomainError, fromDbError, log } from "@wonder/core";
import type { Db } from "@wonder/db";

/** Reading and settling App errors, for platform administrators: the caller has checked. Service client. */
export interface AppErrorItem {
  id: string;
  event: string;
  route: string | null;
  detail: string | null;
  ref: string | null;
  seen: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

export async function appErrors(service: Db, fixed: boolean, limit = 50): Promise<AppErrorItem[]> {
  const q = service.from("app_errors").select("id, event, route, detail, last_ref, seen, first_seen_at, last_seen_at");
  const { data, error } = await (fixed ? q.not("resolved_at", "is", null) : q.is("resolved_at", null)).order("last_seen_at", { ascending: false }).limit(limit);
  if (error) throw fromDbError(error);
  return data.map((r) => ({ id: r.id, event: r.event, route: r.route, detail: r.detail, ref: r.last_ref, seen: r.seen, firstSeenAt: r.first_seen_at, lastSeenAt: r.last_seen_at }));
}

export async function markFixed(service: Db, adminCreatorId: string, id: string): Promise<void> {
  const { data, error } = await service.rpc("app_error_resolve", { p_creator: adminCreatorId, p_id: id });
  if (error) throw fromDbError(error);
  if (!data) throw new DomainError("not_found", "We couldn't find that error.");
}

/** Anything not seen for 90 days goes (docs/compliance/privacy.md). */
export async function purgeAppErrors(service: Db): Promise<void> {
  const { error } = await service.from("app_errors").delete().lt("last_seen_at", new Date(Date.now() - 90 * 86_400_000).toISOString());
  if (error) log("warn", "jobs.app_errors_purge_failed", { code: error.code });
}
