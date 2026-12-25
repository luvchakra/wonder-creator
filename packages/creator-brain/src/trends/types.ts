/**
 * Trend Kit (docs/trend-kit.md): product-level types. Feature code speaks in platforms, formats and render states,
 * never provider model names.
 */

export const TREND_PLATFORMS = ["youtube", "instagram"] as const;
export type TrendPlatform = (typeof TREND_PLATFORMS)[number];

/**
 * How a source answered for a run. `not_connected` is honest: nothing configured, nothing faked. `removed`: it answered,
 * and its video details have since been deleted because they were 30 days old.
 */
export type TrendSourceState = "ok" | "empty" | "not_connected" | "failed" | "removed";

/**
 * One trending video, public metadata only. No like counts are kept or shown (plan guardrail); YouTube's own view count
 * orders its results, Instagram's own "top media" order ranks Instagram's.
 */
export interface TrendItem {
  platform: TrendPlatform;
  id: string;
  url: string;
  title: string;
  channel: string | null;
  /** "short" (YouTube Shorts-length), "long" (a regular YouTube video) or "reel" (Instagram). */
  format: "short" | "long" | "reel";
  views: number | null;
  durationS: number | null;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  tags: string[];
  /** The first part of the description or caption (untrusted; fenced before it reaches a model). */
  description: string;
}

export interface TrendDiscovery {
  items: TrendItem[];
  status: Record<TrendPlatform, TrendSourceState>;
}

export interface TrendSource {
  readonly platform: TrendPlatform;
  search(topic: string): Promise<TrendItem[]>;
}

export const RUN_STATUSES = ["discovering", "found", "writing", "first_reel", "awaiting_confirmation", "rendering", "ready", "failed"] as const;
export type TrendRunStatus = (typeof RUN_STATUSES)[number];

export const RENDER_STATUSES = ["waiting", "queued", "rendering", "ready", "failed", "not_connected", "removed"] as const;
export type RenderStatus = (typeof RENDER_STATUSES)[number];

/** A run whose writing failed keeps its trends, so the scripts can be asked for again without a new search. */
export const CAN_WRITE_AGAIN = ["scripts_failed", "ai_not_connected"];

export const canWriteScripts = (run: { status: string; errorCode: string | null }) => run.status === "found" || (run.status === "failed" && CAN_WRITE_AGAIN.includes(run.errorCode ?? ""));
