import "server-only";
import { DomainError, fromDbError, log } from "@wonder/core";
import type { Db } from "@wonder/db";
import { TEST_ALERT } from "./describe";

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

export async function openErrorCount(service: Db): Promise<number> {
  const { count } = await service.from("app_errors").select("id", { count: "exact", head: true }).is("resolved_at", null);
  return count ?? 0;
}

export async function markFixed(service: Db, adminCreatorId: string, id: string): Promise<void> {
  const { data, error } = await service.rpc("app_error_resolve", { p_creator: adminCreatorId, p_id: id });
  if (error) throw fromDbError(error);
  if (!data) throw new DomainError("not_found", "We couldn't find that error.");
}

/**
 * An administrator's test: a made-up failure logged like any other, so it proves the whole way to the inbox. The last test
 * is marked fixed first, because one that returns after being fixed is emailed again; there is only ever one row.
 */
export async function raiseTestAlert(service: Db, adminCreatorId: string, requestId: string): Promise<void> {
  const { data, error } = await service.from("app_errors").select("id").eq("event", TEST_ALERT).is("resolved_at", null).limit(1);
  if (error) throw fromDbError(error);
  if (data[0]) await markFixed(service, adminCreatorId, data[0].id);
  log("error", TEST_ALERT, { error: "An administrator asked for this test. Nobody was affected.", requestId });
}

/** Anything not seen for 90 days goes (docs/compliance/privacy.md). */
export async function purgeAppErrors(service: Db): Promise<void> {
  const { error } = await service.from("app_errors").delete().lt("last_seen_at", new Date(Date.now() - 90 * 86_400_000).toISOString());
  if (error) log("warn", "jobs.app_errors_purge_failed", { code: error.code });
}
