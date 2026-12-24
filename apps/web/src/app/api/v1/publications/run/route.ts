import { after, NextResponse, type NextRequest } from "next/server";
import { ownOrigin } from "@/lib/own-origin";
import { publicationTimerAuthorized, sendDuePublications } from "@/lib/scheduled-publications";
import { serviceConfigured } from "@/lib/supabase/service";

export const maxDuration = 300;

/**
 * POST /api/v1/publications/run — sends the scheduled publications that are due (docs/architecture.md › Scheduled
 * publications). Only the database's timer calls it, with a pass that works once; it answers at once and works after.
 */
export async function POST(req: NextRequest) {
  if (!serviceConfigured() || !(await publicationTimerAuthorized(req))) return NextResponse.json({ error: { code: "forbidden" } }, { status: 403 });
  after(() => sendDuePublications(ownOrigin() ?? req.nextUrl.origin));
  return NextResponse.json({ ok: true }, { status: 202, headers: { "cache-control": "no-store" } });
}
