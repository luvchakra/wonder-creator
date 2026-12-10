import { audit, DomainError, log } from "@wonder/core";
import { deleteTrendRun, trendRunView } from "@wonder/creator-brain";
import { after } from "next/server";
import { requireUuid, withApi } from "@/lib/api";
import { serviceClient } from "@/lib/supabase/service";
import { trendReadiness } from "@/lib/trends";

/** GET /api/v1/trend-runs/:id — the run, its trends, style, scripts, render progress and thumbnails. Read-only (polled). */
export const GET = withApi<{ id: string }>(async ({ db }, { id }) => {
  const [run, connected] = await Promise.all([trendRunView(db, serviceClient(), requireUuid(id, "run")), trendReadiness()]);
  if (!run) throw new DomainError("not_found", "We couldn't find that topic.");
  return { run, connected };
});

/** DELETE /api/v1/trend-runs/:id — the run and everything stored for it. */
export const DELETE = withApi<{ id: string }>(async ({ db, creatorId }, { id }) => {
  const runId = requireUuid(id, "run");
  await deleteTrendRun(db, serviceClient(), creatorId, runId);
  after(() => audit(db, { action: "trend_run.deleted", objectType: "trend_run", objectId: runId }).catch(() => log("warn", "trends.audit_failed", {})));
  return { ok: true };
});
