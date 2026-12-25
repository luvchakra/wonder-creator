import { audit, log } from "@wonder/core";
import { requestTrendScripts } from "@wonder/creator-brain";
import { after } from "next/server";
import { checkBudget, requireUuid, withApi } from "@/lib/api";
import { serviceClient } from "@/lib/supabase/service";
import { trendPassAfter } from "@/lib/trends";

export const maxDuration = 300;

/**
 * POST /api/v1/trend-runs/:id/scripts — the paid step after the free search: write the scripts from the trends found (and
 * make Reel 1 when video creation is connected). Answers at once. A second tap while they are being written starts
 * nothing, so nobody pays twice.
 */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId }, { id }) => {
    const runId = requireUuid(id, "run");
    await checkBudget(`trendscripts:${creatorId}`, 5, 24 * 60 * 60_000);
    if (await requestTrendScripts(serviceClient(), creatorId, runId)) {
      trendPassAfter({ runId, creatorId, write: "now" });
      after(() => audit(db, { action: "trend_run.scripts_requested", objectType: "trend_run", objectId: runId }).catch(() => log("warn", "trends.audit_failed", {})));
    }
    return { ok: true };
  },
  { rateLimit: 10 },
);
