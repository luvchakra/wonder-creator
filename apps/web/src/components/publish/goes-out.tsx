"use client";
import { nextPublishingRun } from "@wonder/creator-studio/publish";
import { useNow } from "@/components/client-time";

/** When a scheduled publication really goes out: the daily run after its time, in the viewer's own time zone. */
export function GoesOut({ iso }: { iso: string }) {
  const now = useNow();
  const at = new Date(iso);
  if (!now || Number.isNaN(at.getTime())) return null;
  const run = nextPublishingRun(at > now ? at : now);
  return <time dateTime={run.toISOString()}>Goes out around {run.toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</time>;
}
