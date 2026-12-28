import type { RenderStatus, TrendRunStatus, TrendRunView } from "@wonder/creator-brain";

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
  sources_not_connected: "Searching for trends isn't connected, so none could be found. Nothing was made.",
  sources_failed: "The search didn't answer. Please try again in a while.",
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

/** The platforms a search covers, in words. Only what is connected is named, so nobody waits for results that can't come. */
export function searchedPlatforms(connected: { youtube: boolean; instagram: boolean }): string {
  return [connected.youtube && "YouTube", connected.instagram && "Instagram"].filter(Boolean).join(" and ");
}

/** Said before a search, when only one platform is searched. */
export function onlySearched(connected: { youtube: boolean; instagram: boolean }): string | null {
  if (connected.youtube === connected.instagram) return null;
  return connected.youtube ? "Results come from YouTube only. Instagram isn't searched." : "Results come from Instagram only. YouTube isn't searched.";
}

/** Beside a finished list: why a platform has no videos in it. Null when both answered, or YouTube's list has expired. */
export function missingPlatformNote(status: TrendRunView["sourceStatus"]): string | null {
  const found = (["youtube", "instagram"] as const).filter((p) => status[p] === "ok");
  if (found.length !== 1) return null;
  const [has, other] = found[0] === "youtube" ? ["YouTube", "Instagram"] : ["Instagram", "YouTube"];
  const state = status[found[0] === "youtube" ? "instagram" : "youtube"];
  if (state === "not_connected") return `These are from ${has} only. ${other} isn't searched.`;
  if (state === "failed") return `These are from ${has} only. ${other} didn't answer this time.`;
  if (state === "empty") return `These are from ${has} only. Nothing was found on ${other}.`;
  return null;
}

export function runError(code: string | null): string {
  return (code && RUN_ERROR[code]) || "Something went wrong on our side. Please try again.";
}
