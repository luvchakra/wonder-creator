import type { RenderStatus, TrendRunStatus } from "@wonder/creator-brain";

/** Words for Trend Kit states (docs/trend-kit.md). Colour is never the only signal: every state has a label. */

export const RUN_LABEL: Record<TrendRunStatus, string> = {
  discovering: "Finding trends",
  found: "Trends found",
  writing: "Writing scripts",
  first_reel: "Making Reel 1",
  awaiting_confirmation: "Waiting for you",
  rendering: "Making the rest",
  ready: "Ready",
  failed: "Didn't finish",
};

export const IN_PROGRESS = new Set<TrendRunStatus>(["discovering", "writing", "first_reel", "rendering"]);

export const RUN_ERROR: Record<string, string> = {
  sources_not_connected: "YouTube and Instagram aren't connected yet, so no trends could be found. Nothing was made.",
  sources_failed: "YouTube or Instagram didn't answer. Please try again in a while.",
  no_trends: "Nothing recent was trending on this topic. Try a broader topic.",
  ai_not_connected: "CreativeMind isn't connected, so the scripts couldn't be written.",
  scripts_failed: "The scripts couldn't be written this time. The trends are kept, so you can ask again.",
};

export const RENDER_LABEL: Record<RenderStatus, string> = {
  waiting: "Waits for your go-ahead",
  queued: "Queued",
  rendering: "Being made",
  ready: "Ready to download",
  failed: "Couldn't be made",
  not_connected: "Video creation isn't connected",
  removed: "Downloaded and removed",
};

export function runError(code: string | null): string {
  return (code && RUN_ERROR[code]) || "Something went wrong on our side. Please try again.";
}
