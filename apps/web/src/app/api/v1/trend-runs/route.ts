import { audit, log } from "@wonder/core";
import { createTrendRun, listTrendRuns } from "@wonder/creator-brain";
import { after } from "next/server";
import { z } from "zod";
import { checkBudget, readJson, withApi } from "@/lib/api";
import { serviceClient } from "@/lib/supabase/service";
import { trendPassAfter } from "@/lib/trends";

export const maxDuration = 300;

const Body = z.object({ topic: z.string().trim().min(2, "Give a topic of at least two letters.").max(120, "Keep the topic under 120 characters.") });

/** GET /api/v1/trend-runs — the creator's runs, newest first (docs/trend-kit.md). `before` pages back. */
export const GET = withApi(async ({ db, req }) => {
  const before = req.nextUrl.searchParams.get("before");
  return { runs: await listTrendRuns(db, { limit: 20, before: before && !Number.isNaN(Date.parse(before)) ? before : null }) };
});

/**
 * POST /api/v1/trend-runs — start a run for a topic. Answers at once; finding trends, writing the scripts and making
 * the first Reel happen after the response. Each run spends real provider money, so runs have a daily budget.
 */
export const POST = withApi(
  async ({ db, creatorId, req }) => {
    const { topic } = Body.parse(await readJson(req, 4_000));
    await checkBudget(`trendrun:${creatorId}`, 5, 24 * 60 * 60_000);
    const run = await createTrendRun(serviceClient(), creatorId, topic);
    trendPassAfter({ origin: req.nextUrl.origin, runId: run.id, creatorId, prepare: true });
    after(() => audit(db, { action: "trend_run.started", objectType: "trend_run", objectId: run.id }).catch(() => log("warn", "trends.audit_failed", {})));
    return { run };
  },
  { rateLimit: 10 },
);
