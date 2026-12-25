import { DomainError, log } from "@wonder/core";
import type { TrendDiscovery, TrendItem, TrendPlatform, TrendSource, TrendSourceState } from "./types";

/**
 * Finding what is trending on a topic (docs/trend-kit.md › Discovery). Each platform is an adapter over its official
 * API; keys travel in headers, never URLs. A platform without credentials is `not_connected` — the run says so, and
 * nothing is invented in its place. Results are public metadata only, kept small, and treated as untrusted text.
 */

const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";
const GRAPH_API = "https://graph.facebook.com";
const LOOKBACK_DAYS = 30;
const SHORTS_MAX_S = 180;
const REGULAR_MAX_S = 20 * 60;
const KEEP = { short: 6, long: 4, reel: 6 } as const;
const DESCRIPTION_CHARS = 400;
const TIMEOUT_MS = 15_000;

/** ISO-8601 duration ("PT1M5S", "P0D") to seconds; null when it can't be read. */
export function isoDurationSeconds(v: string | null | undefined): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v ?? "");
  if (!m) return null;
  const [, d, h, min, s] = m.map((x) => Number(x ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

/** A topic as an Instagram hashtag: letters and digits only (any script), lower-case. */
export function hashtagFor(topic: string): string {
  return topic
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}_]/gu, "")
    .slice(0, 60);
}

const clip = (s: string | null | undefined, n = DESCRIPTION_CHARS) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Views per day since publishing: a fair "trending" rank between a new video and an old one. */
export function trendScore(item: Pick<TrendItem, "views" | "publishedAt">, now = Date.now()): number {
  const views = item.views ?? 0;
  const age = item.publishedAt ? Math.max(1, (now - Date.parse(item.publishedAt)) / 86_400_000) : LOOKBACK_DAYS;
  return views / age;
}

async function getJson(fetcher: typeof fetch, url: string, headers: Record<string, string>, what: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetcher(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new DomainError("provider_failed", `${what} didn't respond.`, { cause: e });
  }
  if (!res.ok) throw new DomainError(res.status === 429 ? "rate_limited" : "provider_failed", `${what} couldn't be searched right now.`, { details: { status: res.status } });
  return res.json();
}

interface YtSearch {
  nextPageToken?: string;
  items?: Array<{ id?: { videoId?: string } }>;
}
interface YtVideos {
  items?: Array<{
    id: string;
    snippet?: { title?: string; channelTitle?: string; publishedAt?: string; description?: string; tags?: string[]; thumbnails?: Record<string, { url?: string }> };
    statistics?: { viewCount?: string };
    contentDetails?: { duration?: string };
  }>;
}

/**
 * YouTube Data API v3: the most-viewed recent Shorts-length and regular videos on the topic. Searches are the scarce part
 * (100 a day for the whole app), so one search covers both lengths, and a second runs only when one length is short.
 */
export class YouTubeTrends implements TrendSource {
  readonly platform = "youtube" as const;
  private apiKey: string;
  private fetch: typeof fetch;
  constructor(opts: { apiKey: string; fetch?: typeof fetch }) {
    this.apiKey = opts.apiKey;
    this.fetch = opts.fetch ?? fetch;
  }

  async search(topic: string, now = Date.now()): Promise<TrendItem[]> {
    const items = new Map<string, TrendItem>();
    const best = (f: TrendItem["format"], n: number) =>
      [...items.values()]
        .filter((i) => i.format === f)
        .sort((a, b) => trendScore(b, now) - trendScore(a, now))
        .slice(0, n);
    const add = (found: TrendItem[]) => found.forEach((i) => items.set(i.id, i));

    const first = await this.find(topic, "any", 50, now);
    add(first.items);
    const missing = best("long", KEEP.long).length < KEEP.long ? "medium" : best("short", KEEP.short).length < KEEP.short ? "short" : null;
    if (missing && first.more) {
      try {
        add((await this.find(topic, missing, 15, now)).items);
      } catch (e) {
        if (!items.size) throw e; // what the first search found still stands
      }
    }
    return [...best("short", KEEP.short), ...best("long", KEEP.long)];
  }

  /** One search, then the details of what it found. `more` says YouTube has further results. */
  private async find(topic: string, duration: "any" | "short" | "medium", max: number, now: number): Promise<{ items: TrendItem[]; more: boolean }> {
    const headers = { "x-goog-api-key": this.apiKey, accept: "application/json" };
    const after = new Date(now - LOOKBACK_DAYS * 86_400_000).toISOString();
    const query = new URLSearchParams({ part: "id", type: "video", q: topic, order: "viewCount", publishedAfter: after, maxResults: String(max), videoDuration: duration, safeSearch: "moderate" });
    const search = (await getJson(this.fetch, `${YOUTUBE_API}/search?${query}`, headers, "YouTube")) as YtSearch;
    const more = !!search.nextPageToken;
    const ids = [...new Set((search.items ?? []).map((i) => i.id?.videoId).filter((v): v is string => !!v && /^[\w-]{6,20}$/.test(v)))];
    if (!ids.length) return { items: [], more };
    const videos = (await getJson(this.fetch, `${YOUTUBE_API}/videos?${new URLSearchParams({ part: "snippet,statistics,contentDetails", id: ids.join(",") })}`, headers, "YouTube")) as YtVideos;
    const items: TrendItem[] = (videos.items ?? []).map((v) => {
      const durationS = isoDurationSeconds(v.contentDetails?.duration);
      const thumbs = v.snippet?.thumbnails ?? {};
      return {
        platform: "youtube",
        id: v.id,
        url: durationS !== null && durationS <= SHORTS_MAX_S ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`,
        title: clip(v.snippet?.title, 200),
        channel: clip(v.snippet?.channelTitle, 100) || null,
        format: durationS !== null && durationS <= SHORTS_MAX_S ? "short" : "long",
        views: v.statistics?.viewCount ? Number(v.statistics.viewCount) : null,
        durationS,
        publishedAt: v.snippet?.publishedAt ?? null,
        thumbnailUrl: (thumbs.high ?? thumbs.medium ?? thumbs.default)?.url ?? null,
        tags: (v.snippet?.tags ?? []).slice(0, 12).map((t) => clip(t, 40)),
        description: clip(v.snippet?.description),
      };
    });
    // Live streams (no length yet), films and long recordings aren't something to learn a one-minute video from.
    return { items: items.filter((i) => i.durationS === null || (i.durationS > 0 && i.durationS <= REGULAR_MAX_S)), more };
  }
}

interface GraphHashtag {
  data?: Array<{ id?: string }>;
}
interface GraphMedia {
  data?: Array<{ id: string; caption?: string; media_type?: string; media_product_type?: string; permalink?: string; timestamp?: string }>;
}

/**
 * Instagram Graph API hashtag search: the top Reels under the topic's hashtag. It needs an Instagram professional
 * account connected to a Meta app (a user id and an access token with instagram_basic); Instagram limits each account
 * to 30 different hashtags a week.
 */
export class InstagramTrends implements TrendSource {
  readonly platform = "instagram" as const;
  private token: string;
  private userId: string;
  private version: string;
  private fetch: typeof fetch;
  constructor(opts: { accessToken: string; userId: string; apiVersion?: string; fetch?: typeof fetch }) {
    this.token = opts.accessToken;
    this.userId = opts.userId;
    this.version = /^v\d+\.\d+$/.test(opts.apiVersion ?? "") ? opts.apiVersion! : "v23.0";
    this.fetch = opts.fetch ?? fetch;
  }

  async search(topic: string): Promise<TrendItem[]> {
    const tag = hashtagFor(topic);
    if (!tag) return [];
    const headers = { authorization: `Bearer ${this.token}`, accept: "application/json" };
    const base = `${GRAPH_API}/${this.version}`;
    const found = (await getJson(this.fetch, `${base}/ig_hashtag_search?${new URLSearchParams({ user_id: this.userId, q: tag })}`, headers, "Instagram")) as GraphHashtag;
    const hashtagId = found.data?.[0]?.id;
    if (!hashtagId || !/^\d+$/.test(hashtagId)) return [];
    const media = (await getJson(
      this.fetch,
      `${base}/${hashtagId}/top_media?${new URLSearchParams({ user_id: this.userId, fields: "id,caption,media_type,media_product_type,permalink,timestamp", limit: "30" })}`,
      headers,
      "Instagram",
    )) as GraphMedia;
    return (media.data ?? [])
      .filter((m) => m.media_product_type === "REELS" || m.media_type === "VIDEO")
      .filter((m) => typeof m.permalink === "string" && /^https:\/\/(www\.)?instagram\.com\//.test(m.permalink))
      .slice(0, KEEP.reel)
      .map((m) => {
        const caption = clip(m.caption);
        return {
          platform: "instagram",
          id: m.id,
          url: m.permalink!,
          title: clip(caption.split(/[.!?\n]/)[0], 120) || `#${tag}`,
          channel: null,
          format: "reel",
          views: null,
          durationS: null,
          publishedAt: m.timestamp ?? null,
          thumbnailUrl: null,
          tags: [...caption.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((x) => x[1]).slice(0, 12),
          description: caption,
        } satisfies TrendItem;
      });
  }
}

export interface TrendSourcesEnv {
  WONDERCREATOR_YOUTUBE_API_KEY?: string;
  YOUTUBE_API_KEY?: string;
  WONDERCREATOR_INSTAGRAM_ACCESS_TOKEN?: string;
  WONDERCREATOR_INSTAGRAM_USER_ID?: string;
  WONDERCREATOR_INSTAGRAM_API_VERSION?: string;
}

export type TrendSources = Partial<Record<TrendPlatform, TrendSource>>;

/** The configured sources. A platform without credentials is simply absent (and reported as not connected). */
export function selectTrendSources(env: TrendSourcesEnv = process.env as TrendSourcesEnv): TrendSources {
  const out: TrendSources = {};
  const yt = env.WONDERCREATOR_YOUTUBE_API_KEY?.trim() || env.YOUTUBE_API_KEY?.trim();
  if (yt) out.youtube = new YouTubeTrends({ apiKey: yt });
  const igToken = env.WONDERCREATOR_INSTAGRAM_ACCESS_TOKEN?.trim();
  const igUser = env.WONDERCREATOR_INSTAGRAM_USER_ID?.trim();
  if (igToken && igUser && /^\d+$/.test(igUser)) out.instagram = new InstagramTrends({ accessToken: igToken, userId: igUser, apiVersion: env.WONDERCREATOR_INSTAGRAM_API_VERSION?.trim() });
  return out;
}

/** Ask every platform at once; one failing never hides the other's results. */
export async function discoverTrends(sources: TrendSources, topic: string): Promise<TrendDiscovery> {
  const platforms: TrendPlatform[] = ["youtube", "instagram"];
  const status = {} as Record<TrendPlatform, TrendSourceState>;
  const items: TrendItem[] = [];
  await Promise.all(
    platforms.map(async (p) => {
      const source = sources[p];
      if (!source) {
        status[p] = "not_connected";
        return;
      }
      try {
        const found = await source.search(topic);
        status[p] = found.length ? "ok" : "empty";
        items.push(...found);
      } catch (e) {
        status[p] = "failed";
        log("warn", "trends.source_failed", { platform: p, code: e instanceof DomainError ? e.code : "internal" });
      }
    }),
  );
  items.sort((a, b) => platforms.indexOf(a.platform) - platforms.indexOf(b.platform));
  return { items, status };
}
