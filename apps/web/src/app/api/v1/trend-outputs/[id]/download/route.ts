import { audit, log } from "@wonder/core";
import { trendDownloadLink } from "@wonder/creator-brain";
import { after } from "next/server";
import { requireUuid, withApi } from "@/lib/api";
import { serviceClient } from "@/lib/supabase/service";

/**
 * POST /api/v1/trend-outputs/:id/download — a ten-minute link to download a rendered Reel or video. The first download
 * starts the one-day countdown after which the file is removed (the run keeps its script, caption and tags).
 */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId }, { id }) => {
    const outputId = requireUuid(id, "video");
    const link = await trendDownloadLink(db, serviceClient(), creatorId, outputId);
    after(() => audit(db, { action: "trend_output.downloaded", objectType: "trend_output", objectId: outputId }).catch(() => log("warn", "trends.audit_failed", {})));
    return link;
  },
  { rateLimit: 30 },
);
