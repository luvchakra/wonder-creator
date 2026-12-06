import { DomainError } from "@wonder/core";

/**
 * Video generation for Trend Kit (docs/trend-kit.md › Rendering). Provider-neutral: feature code starts a clip, checks
 * on it, and downloads the result. A Reel or video is made clip by clip: the first clip from a prompt, every later one
 * by extending the video so far, so the result is one continuous file with its own sound (voice, music, effects).
 *
 * The Gemini (Veo) quirks stay in this file: long-running operations, the key in a header (never a URL), the provider's
 * copy referenced by URI when extending, and downloads only from Google's own API host.
 */

export type VideoAspect = "9:16" | "16:9";

export interface StartClip {
  prompt: string;
  aspectRatio: VideoAspect;
  /** The provider's copy of the video so far: the new clip continues it. */
  extendUri?: string | null;
}

export type ClipStatus = { done: false } | { done: true; uri: string };

export interface VideoProvider {
  readonly name: string;
  /** False when nothing is configured: the page says "Video creation isn't connected" — never a fake video. */
  readonly live: boolean;
  readonly model: string;
  start(req: StartClip): Promise<{ operation: string }>;
  check(operation: string): Promise<ClipStatus>;
  download(uri: string): Promise<Uint8Array>;
}

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const OPERATION = /^models\/[\w.-]+\/operations\/[\w.-]+$/;
const MAX_VIDEO_BYTES = 95 * 1024 * 1024;

interface Operation {
  name?: string;
  done?: boolean;
  error?: { code?: number; message?: string };
  response?: {
    generateVideoResponse?: {
      generatedSamples?: Array<{ video?: { uri?: string } }>;
      raiMediaFilteredCount?: number;
      raiMediaFilteredReasons?: string[];
    };
  };
}

/** Only Google's API host gets the key; anything else is refused (no key leaks, no fetching arbitrary URLs). */
export function isProviderVideoUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    return u.protocol === "https:" && u.hostname === "generativelanguage.googleapis.com";
  } catch {
    return false;
  }
}

export class GeminiVideoProvider implements VideoProvider {
  readonly name = "gemini";
  readonly live = true;
  readonly model: string;
  private apiKey: string;
  private fetch: typeof fetch;

  constructor(opts: { apiKey: string; model: string; fetch?: typeof fetch }) {
    this.apiKey = opts.apiKey;
    this.model = opts.model;
    this.fetch = opts.fetch ?? fetch;
  }

  private async call(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    try {
      return await this.fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), "x-goog-api-key": this.apiKey }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      throw new DomainError("provider_failed", "Video creation didn't respond. Please try again.", { cause: e });
    }
  }

  async start(req: StartClip): Promise<{ operation: string }> {
    if (req.extendUri && !isProviderVideoUri(req.extendUri)) throw new DomainError("validation", "That video can't be continued.");
    const instance: Record<string, unknown> = { prompt: req.prompt };
    if (req.extendUri) instance.video = { uri: req.extendUri };
    const res = await this.call(
      `${API_BASE}/models/${encodeURIComponent(this.model)}:predictLongRunning`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        // Extension needs 8-second, 720p clips in the source video's aspect ratio (stated explicitly: a missing ratio
        // defaults to 16:9 and a vertical extension is refused).
        body: JSON.stringify({ instances: [instance], parameters: { aspectRatio: req.aspectRatio, resolution: "720p", durationSeconds: 8 } }),
      },
      60_000,
    );
    if (!res.ok) {
      throw new DomainError(res.status === 429 ? "rate_limited" : "provider_failed", res.status === 429 ? "Video creation is busy. Please try again shortly." : "Video creation couldn't start.", { details: { status: res.status } });
    }
    const op = (await res.json().catch(() => null)) as Operation | null;
    if (!op?.name || !OPERATION.test(op.name)) throw new DomainError("provider_failed", "Video creation couldn't start.");
    return { operation: op.name };
  }

  async check(operation: string): Promise<ClipStatus> {
    if (!OPERATION.test(operation)) throw new DomainError("validation", "Unknown video operation.");
    const res = await this.call(`${API_BASE}/${operation}`, { method: "GET" }, 30_000);
    if (!res.ok) throw new DomainError(res.status === 429 ? "rate_limited" : "provider_failed", "Video creation couldn't be checked.", { details: { status: res.status } });
    const op = (await res.json().catch(() => null)) as Operation | null;
    if (!op) throw new DomainError("provider_failed", "Video creation couldn't be checked.");
    if (!op.done) return { done: false };
    if (op.error) throw new DomainError("provider_failed", "This clip couldn't be created.", { details: { code: op.error.code } });
    const r = op.response?.generateVideoResponse;
    const uri = r?.generatedSamples?.[0]?.video?.uri;
    if (!uri) throw new DomainError("provider_failed", "This clip couldn't be created.", { details: { blocked: !!r?.raiMediaFilteredCount } });
    if (!isProviderVideoUri(uri)) throw new DomainError("provider_failed", "Video creation returned an unexpected link.");
    return { done: true, uri };
  }

  async download(uri: string): Promise<Uint8Array> {
    if (!isProviderVideoUri(uri)) throw new DomainError("validation", "That video can't be downloaded.");
    // The file endpoint may redirect to signed storage. Redirects are followed by hand, without the key, so the key
    // only ever goes to Google's API host.
    let res = await this.call(uri, { method: "GET", redirect: "manual" }, 120_000);
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next || !next.startsWith("https://")) throw new DomainError("provider_failed", "The video couldn't be downloaded.");
      try {
        res = await this.fetch(next, { signal: AbortSignal.timeout(120_000) });
      } catch (e) {
        throw new DomainError("provider_failed", "The video couldn't be downloaded.", { cause: e });
      }
    }
    if (!res.ok) throw new DomainError("provider_failed", "The video couldn't be downloaded.", { details: { status: res.status } });
    const size = Number(res.headers.get("content-length") ?? 0);
    if (size > MAX_VIDEO_BYTES) throw new DomainError("payload_too_large", "The video is too large to keep.");
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > MAX_VIDEO_BYTES) throw new DomainError("payload_too_large", "The video is too large to keep.");
    // An MP4 has an "ftyp" box at byte 4.
    if (bytes.byteLength < 12 || String.fromCharCode(...bytes.subarray(4, 8)) !== "ftyp") throw new DomainError("provider_failed", "Video creation returned something that isn't a video.");
    return bytes;
  }
}

/** Nothing configured: honest, never fake. */
export class UnavailableVideoProvider implements VideoProvider {
  readonly name = "none";
  readonly live = false;
  readonly model = "none";
  private fail(): never {
    throw new DomainError("provider_unavailable", "Video creation isn't connected.");
  }
  async start(): Promise<never> {
    this.fail();
  }
  async check(): Promise<never> {
    this.fail();
  }
  async download(): Promise<never> {
    this.fail();
  }
}

export interface VideoEnv {
  WONDERCREATOR_VIDEO_PROVIDER?: string;
  WONDERCREATOR_VIDEO_API_KEY?: string;
  WONDERCREATOR_VIDEO_MODEL?: string;
  GEMINI_API_KEY?: string;
  WONDERCREATOR_AI_PROVIDER?: string;
  WONDERCREATOR_AI_API_KEY?: string;
}

/**
 * The configured video provider. Gemini (Veo) by default; its key is WONDERCREATOR_VIDEO_API_KEY or GEMINI_API_KEY, or
 * the CreativeMind key when CreativeMind runs on Gemini. The model must be named (WONDERCREATOR_VIDEO_MODEL): video
 * models are retired often and each clip costs money, so nothing is guessed.
 */
export function selectVideoProvider(env: VideoEnv = process.env as VideoEnv): VideoProvider {
  const wanted = env.WONDERCREATOR_VIDEO_PROVIDER?.trim().toLowerCase() || "gemini";
  if (wanted !== "gemini") return new UnavailableVideoProvider();
  const key = env.WONDERCREATOR_VIDEO_API_KEY?.trim() || env.GEMINI_API_KEY?.trim() || (env.WONDERCREATOR_AI_PROVIDER?.trim().toLowerCase() === "gemini" ? env.WONDERCREATOR_AI_API_KEY?.trim() : undefined);
  const model = env.WONDERCREATOR_VIDEO_MODEL?.trim();
  return key && model && /^[\w.-]+$/.test(model) ? new GeminiVideoProvider({ apiKey: key, model }) : new UnavailableVideoProvider();
}
