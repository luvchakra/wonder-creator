import "server-only";
import { log } from "@wonder/core";
import {
  advanceTrendRenders,
  prepareTrendRun,
  resolveImageModel,
  runTrendThumbnails,
  selectTrendSources,
  selectVideoProvider,
  type CreativeModelProvider,
  type TrendDeps,
} from "@wonder/creator-brain";
import { after } from "next/server";
import sharp from "sharp";
import { providerFor } from "./brain";
import { ownOrigin } from "./own-origin";
import { platformImageProvider, platformProvider } from "./platform-ai";
import { platformEnv } from "./platform-connections";
import { serviceClient } from "./supabase/service";

/**
 * App wiring for Trend Kit (docs/trend-kit.md). Work happens after the response: each pass runs for up to ~4.5 minutes
 * (scripts, thumbnails, then checking on the clips being made), and when clips are still being made it hands over to
 * a fresh pass through /api/v1/trend-runs/work (protected by CRON_SECRET) at the app's own configured address
 * (`ownOrigin`). The daily job picks up anything left over, and the run page offers "Continue" if the chain was ever
 * broken. A page never waits on a provider.
 */

const PASS_MS = 270_000;

/** A YouTube thumbnail: 1280×720 JPEG (YouTube doesn't take WebP), under its 2 MB limit. */
export async function toThumbnail(bytes: Uint8Array) {
  const out = await sharp(bytes, { failOn: "error" }).rotate().resize(1280, 720, { fit: "cover", position: "attention" }).jpeg({ quality: 86, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  return { bytes: new Uint8Array(out.data), width: out.info.width, height: out.info.height };
}

/** Keys come from Platform admin › Platform connections, with the environment as the fallback (platform-connections.ts). */
export async function trendDeps(model?: CreativeModelProvider): Promise<TrendDeps> {
  const env = await platformEnv();
  return {
    service: serviceClient(),
    model: model ?? (await platformProvider()),
    video: selectVideoProvider(env),
    images: await platformImageProvider(),
    imageModel: resolveImageModel({ qualityIntent: "standard", purpose: "hero" }),
    sources: selectTrendSources(env),
    toThumbnail,
  };
}

/** What's connected, for the page's honest "not connected" notes (names no technology). */
export async function trendReadiness() {
  const env = await platformEnv();
  const sources = selectTrendSources(env);
  return { youtube: !!sources.youtube, instagram: !!sources.instagram, video: selectVideoProvider(env).live, thumbnails: (await platformImageProvider()).live };
}

async function chain(runId?: string) {
  const secret = process.env.CRON_SECRET;
  // The address is the app's own, from configuration — never a request's Host header, which the caller chooses.
  const origin = ownOrigin();
  if (!secret || !origin) return; // the daily job and the page's "Continue" carry on instead
  try {
    await fetch(`${origin}/api/v1/trend-runs/work`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify(runId ? { runId } : {}),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    log("warn", "trends.chain_failed", {});
  }
}

/** One background pass for a run: prepare it (if new), make thumbnails (if queued), then advance its clips. */
export async function trendPass(opts: { runId?: string; creatorId?: string; prepare?: boolean; thumbnails?: boolean }) {
  const deadlineAt = Date.now() + PASS_MS;
  const model = opts.prepare && opts.creatorId ? (await providerFor(opts.creatorId)).provider : undefined;
  const deps = await trendDeps(model);
  try {
    if (opts.prepare && opts.runId) await prepareTrendRun(deps, opts.runId);
    if (opts.thumbnails && opts.runId) await runTrendThumbnails(deps, opts.runId);
    const { pending } = await advanceTrendRenders(deps, { deadlineAt, runId: opts.runId });
    if (pending) await chain(opts.runId);
  } catch (e) {
    log("warn", "trends.pass_failed", { runId: opts.runId, error: e instanceof Error ? e.name : "unknown" });
  }
}

/** The video provider alone, for a confirm (same source of keys as a pass). */
export async function trendVideoProvider() {
  return selectVideoProvider(await platformEnv());
}

export function trendPassAfter(opts: Parameters<typeof trendPass>[0]) {
  after(() => trendPass(opts));
}
