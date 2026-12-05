import { DomainError } from "@wonder/core";
import { requireUuid, withApi } from "@/lib/api";
import { trendPassAfter } from "@/lib/trends";

export const maxDuration = 300;

/**
 * POST /api/v1/trend-runs/:id/continue — pick a run's background work back up if it ever stopped (a broken hand-over
 * between passes). Safe to repeat: a run is only prepared once, and each clip is held by one worker at a time.
 */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId, req }, { id }) => {
    const runId = requireUuid(id, "run");
    const { data: run } = await db.from("trend_runs").select("status").eq("id", runId).maybeSingle();
    if (!run) throw new DomainError("not_found", "We couldn't find that run.");
    trendPassAfter({ origin: req.nextUrl.origin, runId, creatorId, prepare: run.status === "discovering" || run.status === "writing", thumbnails: run.status === "rendering" || run.status === "ready" });
    return { ok: true };
  },
  { rateLimit: 6 },
);
