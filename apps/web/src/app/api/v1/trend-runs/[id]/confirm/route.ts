import { audit, log } from "@wonder/core";
import { confirmTrendRun } from "@wonder/creator-brain";
import { after } from "next/server";
import { checkBudget, requireUuid, withApi } from "@/lib/api";
import { platformImageProvider } from "@/lib/platform-ai";
import { serviceClient } from "@/lib/supabase/service";
import { trendPassAfter, trendVideoProvider } from "@/lib/trends";

export const maxDuration = 300;

/**
 * POST /api/v1/trend-runs/:id/confirm — the creator's go-ahead after the first Reel: the other two Reels, the YouTube
 * video and its two thumbnails are made. Confirming twice queues nothing twice.
 */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId }, { id }) => {
    const runId = requireUuid(id, "run");
    await checkBudget(`trendconfirm:${creatorId}`, 5, 24 * 60 * 60_000);
    await confirmTrendRun({ service: serviceClient(), video: await trendVideoProvider(), images: await platformImageProvider() }, creatorId, runId);
    trendPassAfter({ runId, thumbnails: true });
    after(() => audit(db, { action: "trend_run.confirmed", objectType: "trend_run", objectId: runId }).catch(() => log("warn", "trends.audit_failed", {})));
    return { ok: true };
  },
  { rateLimit: 10 },
);
