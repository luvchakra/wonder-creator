import "server-only";
import { log } from "@wonder/core";
import { platformEnv } from "./platform-connections";

/** How a saved YouTube video may be shown: in our player, or on YouTube because it is for children or wasn't checked. */
export type YouTubePlayback = "here" | "children" | "unchecked";

/**
 * YouTube's Developer Policies (III.E.4.j) ask that every embedded video's "made for kids" status is looked up. The
 * answer is remembered for a day at most (never stored with the Material), and anything but a clear "no" isn't embedded.
 */
export async function youtubePlayback(videoId: string): Promise<YouTubePlayback> {
  if (!/^[\w-]{6,20}$/.test(videoId)) return "unchecked";
  try {
    const env = await platformEnv();
    const key = env.WONDERCREATOR_YOUTUBE_API_KEY?.trim() || env.YOUTUBE_API_KEY?.trim();
    if (!key) return "unchecked";
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${new URLSearchParams({ part: "status", id: videoId })}`, {
      headers: { "x-goog-api-key": key, accept: "application/json" },
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) {
      log("warn", "youtube.status_failed", { status: res.status });
      return "unchecked";
    }
    const body = (await res.json()) as { items?: Array<{ status?: { madeForKids?: boolean } }> };
    const kids = body.items?.[0]?.status?.madeForKids;
    return kids === false ? "here" : kids === true ? "children" : "unchecked";
  } catch {
    log("warn", "youtube.status_failed", {});
    return "unchecked";
  }
}
