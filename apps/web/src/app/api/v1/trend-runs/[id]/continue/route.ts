import { DomainError } from "@wonder/core";
import { requireUuid, withApi } from "@/lib/api";
import { trendPassAfter } from "@/lib/trends";

export const maxDuration = 300;

/**
 * POST /api/v1/trend-runs/:id/continue — pick a run's background work back up if it ever stopped (a broken hand-over
 * between passes). Safe to repeat: scripts are only taken over once their worker has gone quiet, and each clip is held by one worker at a time.
 */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId }, { id }) => {
    const runId = requireUuid(id, "run");
    const { data: run } = await db.from("trend_runs").select("status").eq("id", runId).maybeSingle();
    if (!run) throw new DomainError("not_found", "We couldn't find that topic.");
    trendPassAfter({ runId, creatorId, find: run.status === "discovering", write: run.status === "writing" ? "resume" : undefined, thumbnails: run.status === "rendering" || run.status === "ready" });
    return { ok: true };
  },
  { rateLimit: 6 },
);
