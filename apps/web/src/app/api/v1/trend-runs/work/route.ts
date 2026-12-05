import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { trendPassAfter } from "@/lib/trends";

export const maxDuration = 300;

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || got.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(secret));
}

/**
 * POST /api/v1/trend-runs/work — the next background pass for clips still being made (docs/trend-kit.md). Only the
 * server calls it (CRON_SECRET); it answers at once and works after the response.
 */
export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: { code: "forbidden" } }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { runId?: unknown };
  const runId = typeof body.runId === "string" && /^[0-9a-f-]{36}$/i.test(body.runId) ? body.runId : undefined;
  trendPassAfter({ origin: req.nextUrl.origin, runId });
  return NextResponse.json({ ok: true }, { status: 202, headers: { "cache-control": "no-store" } });
}
