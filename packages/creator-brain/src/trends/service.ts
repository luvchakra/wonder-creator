import { createHash } from "node:crypto";
import { DomainError, isDomainError, log } from "@wonder/core";
import type { Db, Json, JsonValue } from "@wonder/db";
import type { CreativeModelProvider } from "../providers/types";
import type { ImageProvider } from "../images/types";
import { discoverTrends, type TrendSources } from "./discovery";
import { clipPrompt, clipSeconds, TREND_PROMPT_VERSION, THUMBNAIL_SYSTEM, thumbnailPrompt, writeTrendKit, type ReelScript, type TrendStyle, type VideoScript } from "./scripts";
import { CAN_WRITE_AGAIN, canWriteScripts, type RenderStatus, type TrendItem, type TrendPlatform, type TrendRunStatus, type TrendSourceState } from "./types";
import type { VideoProvider } from "./video";

/**
 * Trend Kit runs (docs/trend-kit.md). A run is pipeline state: the server writes it with the service client, always
 * scoped by a server-resolved creator id; creators read their own through RLS. The flow:
 *
 *   discovering → found (the free search ends here) → writing (the creator asked for scripts) → first_reel (Reel 1)
 *   → awaiting_confirmation → rendering (the other two Reels, the video and two thumbnails) → ready
 *
 * Nothing that costs money runs until the creator asks for it: once for the scripts and Reel 1, once for the rest. Rendered videos are kept only until they
 * are downloaded (a day's grace) or for 7 days; scripts, captions, tags and thumbnails stay with the run.
 */

export const TREND_BUCKET = "creator-media";
const POLL_MS = 10_000;
const LEASE_MS = 3 * 60_000;
/** A topic YouTube was asked about this recently isn't searched again. */
const REUSE_MS = 24 * 3_600_000;
/** YouTube's rules: its data is kept for 30 calendar days (UTC) at most, counted from when YouTube was asked. */
const YOUTUBE_KEEP_DAYS = 30;
const STALE_WRITING_MS = 10 * 60_000;
const KEEP_AFTER_DOWNLOAD_MS = 24 * 3_600_000;
const KEEP_UNDOWNLOADED_MS = 7 * 24 * 3_600_000;
const TERMINAL = new Set<RenderStatus>(["ready", "failed", "not_connected", "removed"]);

export interface TrendDeps {
  service: Db;
  model: CreativeModelProvider;
  video: VideoProvider;
  images: ImageProvider;
  imageModel: string;
  sources: TrendSources;
  /** A YouTube-ready JPEG (1280×720) from a generated image; made where the image library lives (the app). */
  toThumbnail: (bytes: Uint8Array) => Promise<{ bytes: Uint8Array; width: number; height: number }>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const nowOf = (d: Pick<TrendDeps, "now">) => (d.now ? d.now() : Date.now());
const iso = (t: number) => new Date(t).toISOString();
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const errorCode = (e: unknown) => (isDomainError(e) ? e.code : "internal");

const youtubeCutoff = (now: number) => (Math.floor(now / 86_400_000) - YOUTUBE_KEEP_DAYS + 1) * 86_400_000;
export const youtubeExpired = (foundAt: string | null, now: number) => !!foundAt && Date.parse(foundAt) < youtubeCutoff(now);

/** A run's trends, without YouTube's once they are too old to use (even if the daily job hasn't removed them yet). */
function usableTrends(run: { trends: Json; youtube_found_at: string | null }, now: number): TrendItem[] {
  const items = (Array.isArray(run.trends) ? run.trends : []) as unknown as TrendItem[];
  return youtubeExpired(run.youtube_found_at, now) ? items.filter((i) => i.platform !== "youtube") : items;
}

/**
 * Delete what YouTube told us about its videos once it is 30 calendar days old. Only that: other platforms' results, the
 * style, scripts, captions, tags, thumbnails and clips stay with the run. Returns how many runs changed.
 */
export async function expireYouTubeDetails(service: Db, now = Date.now()): Promise<number> {
  const { data, error } = await service.rpc("trend_youtube_expire", { p_before: iso(youtubeCutoff(now)) });
  if (error) throw new DomainError("internal", "Old video details couldn't be removed.", { cause: error });
  return data ?? 0;
}

/** A file name a creator would recognise: "morning-routines-reel-1.mp4". */
export function fileSlug(topic: string, kind: "reel" | "video", sequence: number): string {
  const base =
    topic
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "") // runs were collapsed to one "-" above
      .slice(0, 48) || "trend";
  return `${base}-${kind === "reel" ? `reel-${sequence + 1}` : "youtube-video"}`;
}

export function cleanTopic(raw: string): string {
  const topic = raw.replace(/\s+/g, " ").trim();
  if (topic.length < 2) throw new DomainError("validation", "Give a topic of at least two letters.");
  if (topic.length > 120) throw new DomainError("validation", "Keep the topic under 120 characters.");
  return topic;
}

/** Start a run for a topic: its free search happens in the background. */
export async function createTrendRun(service: Db, creatorId: string, rawTopic: string): Promise<{ id: string }> {
  const topic = cleanTopic(rawTopic);
  const { data, error } = await service.from("trend_runs").insert({ creator_id: creatorId, topic }).select("id").single();
  if (error?.code === "23514") throw new DomainError("validation", "Give a topic of at least two letters."); // only characters that can't be stored
  if (error || !data) throw new DomainError("internal", "That topic couldn't be started.", { cause: error });
  return { id: data.id };
}

function missingSourcesCode(status: Record<TrendPlatform, TrendSourceState>): string {
  const states = Object.values(status);
  if (states.every((s) => s === "not_connected")) return "sources_not_connected";
  if (states.some((s) => s === "failed")) return "sources_failed";
  return "no_trends";
}

/** What YouTube answered for this topic in the last day, for anyone: public videos only, never whose topic it was. */
async function recentYouTube(service: Db, topicKey: string | null, now: number): Promise<{ items: TrendItem[]; foundAt: string } | null> {
  if (!topicKey) return null;
  const { data } = await service
    .from("trend_runs")
    .select("trends, youtube_found_at")
    .eq("topic_key", topicKey)
    .gt("youtube_found_at", iso(now - REUSE_MS))
    .order("youtube_found_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data?.youtube_found_at) return null;
  const items = (Array.isArray(data.trends) ? data.trends : []) as unknown as TrendItem[];
  return { items: items.filter((i) => i.platform === "youtube"), foundAt: data.youtube_found_at };
}

/**
 * The free part: search the platforms and stop. No model is called here, so it costs nobody anything. Safe to repeat:
 * only a run still `discovering` takes the result.
 */
export async function findRunTrends(deps: Pick<TrendDeps, "service" | "sources" | "now">, runId: string): Promise<void> {
  const { service } = deps;
  const { data: run } = await service.from("trend_runs").select("topic, topic_key").eq("id", runId).eq("status", "discovering").maybeSingle();
  if (!run) return;
  const now = nowOf(deps);
  const recent = deps.sources.youtube ? await recentYouTube(service, run.topic_key, now) : null;
  const sources: TrendSources = recent ? { ...deps.sources, youtube: { platform: "youtube", search: async () => recent.items } } : deps.sources;
  const found = await discoverTrends(sources, run.topic);
  const answered = found.status.youtube === "ok" || found.status.youtube === "empty";
  await service
    .from("trend_runs")
    .update({
      ...(found.items.length ? { status: "found" } : { status: "failed", error_code: missingSourcesCode(found.status) }),
      source_status: found.status,
      youtube_found_at: answered ? (recent?.foundAt ?? iso(now)) : null,
      trends: found.items as unknown as JsonValue,
    })
    .eq("id", runId)
    .eq("status", "discovering");
}

/**
 * The creator asked for the scripts (the first paid step). True for the one request that moves the run to `writing`:
 * only that one may start the work, so a double tap never pays twice.
 */
export async function requestTrendScripts(service: Db, creatorId: string, runId: string): Promise<boolean> {
  const { data: claimed } = await service
    .from("trend_runs")
    .update({ status: "writing", error_code: null })
    .eq("id", runId)
    .eq("creator_id", creatorId)
    .neq("trends", "[]") // nothing left to write from
    .or(`status.eq.found,and(status.eq.failed,error_code.in.(${CAN_WRITE_AGAIN.join(",")}))`)
    .select("id")
    .maybeSingle();
  if (claimed) return true;
  const { data: run } = await service.from("trend_runs").select("status").eq("id", runId).eq("creator_id", creatorId).maybeSingle();
  if (!run) throw new DomainError("not_found", "We couldn't find that topic.");
  if (run.status === "found") throw new DomainError("conflict", "The video details were removed after 30 days. Search the topic again.");
  if (run.status === "discovering") throw new DomainError("conflict", "The trends are still being found.");
  if (run.status === "failed") throw new DomainError("conflict", "No trends were found for this topic, so there is nothing to write from.");
  return false; // already being written, or written
}

/**
 * Learn the trends' style, write the four scripts and queue the first Reel. Call it once after `requestTrendScripts`
 * says true; `resume` takes over a run left in `writing` by a crash, after ten minutes.
 */
export async function writeRunScripts(deps: TrendDeps, runId: string, opts: { resume?: boolean } = {}): Promise<void> {
  const { service } = deps;
  const columns = "id, creator_id, topic, trends, youtube_found_at";
  const { data: claimed } = opts.resume
    ? await service
        .from("trend_runs")
        .update({ status: "writing" })
        .eq("id", runId)
        .eq("status", "writing")
        .lt("updated_at", iso(nowOf(deps) - STALE_WRITING_MS))
        .select(columns)
        .maybeSingle()
    : await service.from("trend_runs").select(columns).eq("id", runId).eq("status", "writing").maybeSingle();
  if (!claimed) return;
  const fail = (code: string) => service.from("trend_runs").update({ status: "failed", error_code: code }).eq("id", runId);
  const items = usableTrends(claimed, nowOf(deps));
  if (!items.length) return void (await fail("no_trends"));

  let written: Awaited<ReturnType<typeof writeTrendKit>>;
  try {
    written = await writeTrendKit(deps.model, claimed.topic, items);
  } catch (e) {
    log("warn", "trends.scripts_failed", { runId, code: errorCode(e) });
    await fail(errorCode(e) === "provider_unavailable" ? "ai_not_connected" : "scripts_failed");
    return;
  }
  const { kit } = written;
  const live = deps.video.live;
  const rows = [
    ...kit.reels.map((r, i) => ({ kind: "reel", sequence: i, script: r })),
    { kind: "video", sequence: 3, script: kit.video },
  ].map((o) => ({
    run_id: runId,
    creator_id: claimed.creator_id,
    kind: o.kind,
    sequence: o.sequence,
    script: { ...o.script, promptVersion: TREND_PROMPT_VERSION } as unknown as JsonValue,
    render_steps: o.script.scenes.length,
    render_status: o.sequence === 0 ? (live ? "queued" : "not_connected") : "waiting",
  }));
  const ins = await service.from("trend_outputs").upsert(rows, { onConflict: "run_id,sequence", ignoreDuplicates: true });
  if (ins.error) {
    await fail("internal");
    throw new DomainError("internal", "The scripts couldn't be saved.", { cause: ins.error });
  }
  await service
    .from("trend_runs")
    .update({ style: kit.style as unknown as Json, status: live ? "first_reel" : "awaiting_confirmation" })
    .eq("id", runId);
}

/**
 * The creator's go-ahead: the other two Reels, the YouTube video and its two thumbnails. Only from
 * `awaiting_confirmation`, so a double tap queues nothing twice.
 */
export async function confirmTrendRun(deps: Pick<TrendDeps, "service" | "video" | "images" | "now">, creatorId: string, runId: string): Promise<void> {
  const { service } = deps;
  const { data: run } = await service
    .from("trend_runs")
    .update({ status: "rendering", confirmed_at: iso(nowOf(deps)) })
    .eq("id", runId)
    .eq("creator_id", creatorId)
    .eq("status", "awaiting_confirmation")
    .select("id")
    .maybeSingle();
  if (!run) {
    const { data: exists } = await service.from("trend_runs").select("status").eq("id", runId).eq("creator_id", creatorId).maybeSingle();
    if (!exists) throw new DomainError("not_found", "We couldn't find that topic.");
    if (exists.status === "rendering" || exists.status === "ready") return; // already confirmed
    throw new DomainError("conflict", exists.status === "first_reel" ? "The first Reel is still being made." : "This can't be confirmed now.");
  }
  await service
    .from("trend_outputs")
    .update({ render_status: deps.video.live ? "queued" : "not_connected" })
    .eq("run_id", runId)
    .eq("render_status", "waiting");
  const { data: video } = await service.from("trend_outputs").select("id, script").eq("run_id", runId).eq("kind", "video").maybeSingle();
  const ideas = ((video?.script as unknown as VideoScript | null)?.thumbnails ?? []).slice(0, 2);
  if (video && ideas.length) {
    await service.from("trend_thumbnails").upsert(
      ideas.map((t, i) => ({
        output_id: video.id,
        creator_id: creatorId,
        sequence: i,
        concept: `${t.concept}${t.text ? ` — “${t.text}”` : ""}`.slice(0, 400),
        status: deps.images.live ? "queued" : "not_connected",
      })),
      { onConflict: "output_id,sequence", ignoreDuplicates: true },
    );
  }
  await refreshRunStatus(service, runId);
}

async function storeFile(service: Db, creatorId: string, path: string, bytes: Uint8Array, mime: string, name: string): Promise<string> {
  const up = await service.storage.from(TREND_BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
  if (up.error) throw new DomainError("internal", "The file couldn't be stored.", { cause: up.error });
  const { data, error } = await service
    .from("storage_objects")
    .upsert({ creator_id: creatorId, bucket: TREND_BUCKET, path, mime_type: mime, size_bytes: bytes.byteLength, sha256: sha256(bytes), original_filename: name, security_status: "clean" }, { onConflict: "bucket,path" })
    .select("id")
    .single();
  if (error || !data) throw new DomainError("internal", "The file couldn't be registered.", { cause: error });
  return data.id;
}

async function removeObjects(service: Db, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { data: objs } = await service.from("storage_objects").select("id, bucket, path").in("id", ids);
  const byBucket = new Map<string, string[]>();
  for (const o of objs ?? []) byBucket.set(o.bucket, [...(byBucket.get(o.bucket) ?? []), o.path]);
  for (const [bucket, paths] of byBucket) {
    const r = await service.storage.from(bucket).remove(paths);
    if (r.error) throw new DomainError("internal", "Stored files couldn't be removed.", { cause: r.error });
  }
  await service.from("storage_objects").delete().in("id", ids);
}

/** Make the run's queued thumbnails (two, for the YouTube video). */
export async function runTrendThumbnails(deps: TrendDeps, runId: string): Promise<void> {
  const { service } = deps;
  const { data: run } = await service.from("trend_runs").select("topic, style").eq("id", runId).maybeSingle();
  const { data: video } = await service.from("trend_outputs").select("id, creator_id, script, trend_thumbnails(id, sequence, status)").eq("run_id", runId).eq("kind", "video").maybeSingle();
  if (!run || !video) return;
  const script = video.script as unknown as VideoScript;
  const style = run.style as unknown as TrendStyle;
  for (const t of video.trend_thumbnails.filter((x) => x.status === "queued")) {
    if (!deps.images.live) {
      await service.from("trend_thumbnails").update({ status: "not_connected" }).eq("id", t.id);
      continue;
    }
    const idea = script.thumbnails[t.sequence];
    try {
      const out = await deps.images.generate({
        model: deps.imageModel,
        system: THUMBNAIL_SYSTEM,
        prompt: thumbnailPrompt({ topic: run.topic, title: script.title, concept: idea?.concept ?? script.hook, text: idea?.text ?? "", style }),
        aspectRatio: "16:9",
      });
      const jpeg = await deps.toThumbnail(out.image.bytes);
      const name = `thumbnail-${t.sequence + 1}.jpg`;
      const objectId = await storeFile(service, video.creator_id, `${video.creator_id}/trends/${runId}/${name}`, jpeg.bytes, "image/jpeg", name);
      await service.from("trend_thumbnails").update({ status: "ready", storage_object_id: objectId }).eq("id", t.id);
    } catch (e) {
      log("warn", "trends.thumbnail_failed", { runId, code: errorCode(e) });
      await service.from("trend_thumbnails").update({ status: errorCode(e) === "provider_unavailable" ? "not_connected" : "failed" }).eq("id", t.id);
    }
  }
}

/** Move a run along once its outputs settle: first Reel done → ask for confirmation; everything done → ready. */
export async function refreshRunStatus(service: Db, runId: string): Promise<TrendRunStatus | null> {
  const [{ data: run }, { data: outputs }] = await Promise.all([
    service.from("trend_runs").select("status").eq("id", runId).maybeSingle(),
    service.from("trend_outputs").select("sequence, render_status").eq("run_id", runId),
  ]);
  if (!run) return null;
  const done = (o?: { render_status: string }) => !!o && TERMINAL.has(o.render_status as RenderStatus);
  let next: TrendRunStatus | null = null;
  if (run.status === "first_reel" && done(outputs?.find((o) => o.sequence === 0))) next = "awaiting_confirmation";
  if (run.status === "rendering" && outputs?.length && outputs.every((o) => done(o))) next = "ready";
  if (!next) return run.status as TrendRunStatus;
  await service.from("trend_runs").update({ status: next }).eq("id", runId).eq("status", run.status);
  return next;
}

interface OutputRow {
  id: string;
  run_id: string;
  creator_id: string;
  kind: string;
  sequence: number;
  script: Json;
  render_step: number;
  render_steps: number;
  operation: string | null;
  provider_uri: string | null;
  trend_runs: { style: Json | null; topic: string } | null;
}

/** One step of one output: start the next clip, or check the one in flight (and keep it when the last is done). */
async function stepOutput(deps: TrendDeps, o: OutputRow): Promise<void> {
  const { service, video } = deps;
  const release = (patch: Record<string, unknown>) =>
    service
      .from("trend_outputs")
      .update({ lease_until: null, ...patch })
      .eq("id", o.id);
  if (!video.live) return void (await release({ render_status: "not_connected" }));
  try {
    if (!o.operation) {
      const script = o.script as unknown as ReelScript;
      const scene = script.scenes[o.render_step];
      const style = o.trend_runs?.style as unknown as TrendStyle | null;
      if (!scene || !style) return void (await release({ render_status: "failed", error_code: "script_incomplete" }));
      const started = await video.start({
        prompt: clipPrompt({ style, scene, index: o.render_step, total: o.render_steps, vertical: o.kind === "reel" }),
        aspectRatio: o.kind === "reel" ? "9:16" : "16:9",
        extendUri: o.render_step > 0 ? o.provider_uri : null,
      });
      await release({ operation: started.operation, render_status: "rendering", provider: video.name, model: video.model, error_code: null });
      return;
    }
    const status = await video.check(o.operation);
    if (!status.done) return void (await release({}));
    const next = o.render_step + 1;
    if (next < o.render_steps) {
      // The provider keeps the video so far; the next clip extends it. Nothing is downloaded until the last clip.
      await release({ operation: null, provider_uri: status.uri, render_step: next });
      return;
    }
    const bytes = await video.download(status.uri);
    const name = `${fileSlug(o.trend_runs?.topic ?? "trend", o.kind as "reel" | "video", o.sequence)}.mp4`;
    const objectId = await storeFile(service, o.creator_id, `${o.creator_id}/trends/${o.run_id}/${o.id}.mp4`, bytes, "video/mp4", name);
    await release({
      operation: null,
      provider_uri: status.uri,
      render_step: next,
      render_status: "ready",
      media_object_id: objectId,
      ready_at: iso(nowOf(deps)),
      duration_s: clipSeconds(o.render_steps),
    });
  } catch (e) {
    const code = errorCode(e);
    log("warn", "trends.render_step_failed", { outputId: o.id, step: o.render_step, code });
    if (code === "rate_limited") return void (await service.from("trend_outputs").update({ lease_until: iso(nowOf(deps) + 2 * 60_000) }).eq("id", o.id));
    await release({ render_status: code === "provider_unavailable" ? "not_connected" : "failed", error_code: code, operation: null });
  }
}

/**
 * Advance every render that is due (or one run's), polling the provider until the deadline. Each output is leased while
 * a worker holds it, so two workers never step the same clip. Returns how many outputs are still being made.
 */
export async function advanceTrendRenders(deps: TrendDeps, opts: { deadlineAt: number; runId?: string }): Promise<{ pending: number }> {
  const { service } = deps;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (;;) {
    const t = nowOf(deps);
    let due = service
      .from("trend_outputs")
      .select("id")
      .in("render_status", ["queued", "rendering"])
      .or(`lease_until.is.null,lease_until.lt."${iso(t)}"`)
      .order("created_at")
      .limit(8);
    if (opts.runId) due = due.eq("run_id", opts.runId);
    const { data: candidates } = await due;
    const claimed: OutputRow[] = [];
    for (const c of candidates ?? []) {
      const { data } = await service
        .from("trend_outputs")
        .update({ lease_until: iso(t + LEASE_MS) })
        .eq("id", c.id)
        .or(`lease_until.is.null,lease_until.lt."${iso(t)}"`)
        .select("id, run_id, creator_id, kind, sequence, script, render_step, render_steps, operation, provider_uri, trend_runs(style, topic)")
        .maybeSingle();
      if (data) claimed.push(data as unknown as OutputRow);
    }
    await Promise.all(claimed.map((o) => stepOutput(deps, o)));
    for (const runId of new Set(claimed.map((o) => o.run_id))) await refreshRunStatus(service, runId);

    let left = service.from("trend_outputs").select("id", { count: "exact", head: true }).in("render_status", ["queued", "rendering"]);
    if (opts.runId) left = left.eq("run_id", opts.runId);
    const { count } = await left;
    const pending = count ?? 0;
    if (!pending || nowOf(deps) + POLL_MS + 30_000 > opts.deadlineAt) return { pending };
    await sleep(POLL_MS);
  }
}

/** Remove rendered videos that have served their purpose: a day after the first download, or 7 days unused. */
export async function sweepTrendMedia(service: Db, now = Date.now()): Promise<number> {
  const { data } = await service
    .from("trend_outputs")
    .select("id, media_object_id")
    .eq("render_status", "ready")
    .not("media_object_id", "is", null)
    .or(`downloaded_at.lt."${iso(now - KEEP_AFTER_DOWNLOAD_MS)}",ready_at.lt."${iso(now - KEEP_UNDOWNLOADED_MS)}"`)
    .limit(50);
  const rows = data ?? [];
  if (!rows.length) return 0;
  await removeObjects(
    service,
    rows.map((r) => r.media_object_id!).filter(Boolean),
  );
  await service
    .from("trend_outputs")
    .update({ render_status: "removed", media_object_id: null, media_removed_at: iso(now) })
    .in(
      "id",
      rows.map((r) => r.id),
    );
  return rows.length;
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading (the creator's RLS client checks access; the service client only signs links for what was allowed)
// ---------------------------------------------------------------------------------------------------------------------

export interface TrendThumbnailView {
  id: string;
  sequence: number;
  concept: string;
  status: string;
  previewUrl: string | null;
  downloadUrl: string | null;
}

export interface TrendOutputView {
  id: string;
  kind: "reel" | "video";
  sequence: number;
  script: (ReelScript & Partial<Pick<VideoScript, "description" | "thumbnails">>) | null;
  renderStatus: RenderStatus;
  step: number;
  steps: number;
  durationS: number | null;
  targetS: number;
  hasMedia: boolean;
  downloadedAt: string | null;
  mediaRemovedAt: string | null;
  errorCode: string | null;
  thumbnails: TrendThumbnailView[];
}

export interface TrendRunView {
  id: string;
  topic: string;
  status: TrendRunStatus;
  /** The scripts can be asked for now: the trends are in, or an earlier try failed. */
  canWriteScripts: boolean;
  errorCode: string | null;
  sourceStatus: Partial<Record<TrendPlatform, TrendSourceState>>;
  trends: TrendItem[];
  style: TrendStyle | null;
  createdAt: string;
  confirmedAt: string | null;
  outputs: TrendOutputView[];
}

export interface TrendRunSummary {
  id: string;
  topic: string;
  status: TrendRunStatus;
  createdAt: string;
}

export async function listTrendRuns(db: Db, opts: { limit?: number; before?: string | null } = {}): Promise<TrendRunSummary[]> {
  let q = db
    .from("trend_runs")
    .select("id, topic, status, created_at")
    .order("created_at", { ascending: false })
    .limit(Math.min(opts.limit ?? 20, 50));
  if (opts.before) q = q.lt("created_at", opts.before);
  const { data } = await q;
  return (data ?? []).map((r) => ({ id: r.id, topic: r.topic, status: r.status as TrendRunStatus, createdAt: r.created_at }));
}

export async function trendRunView(db: Db, service: Db, runId: string, now = Date.now()): Promise<TrendRunView | null> {
  const [{ data: run }, { data: outputs }] = await Promise.all([
    db.from("trend_runs").select("id, topic, status, error_code, source_status, trends, youtube_found_at, style, created_at, confirmed_at").eq("id", runId).maybeSingle(),
    db
      .from("trend_outputs")
      .select("id, kind, sequence, script, render_status, render_step, render_steps, duration_s, media_object_id, downloaded_at, media_removed_at, error_code, trend_thumbnails(id, sequence, concept, status, storage_object_id)")
      .eq("run_id", runId)
      .order("sequence"),
  ]);
  if (!run) return null;
  const trends = usableTrends(run, now);
  const sourceStatus = (run.source_status ?? {}) as TrendRunView["sourceStatus"];
  const thumbIds = (outputs ?? []).flatMap((o) => o.trend_thumbnails.map((t) => t.storage_object_id)).filter((v): v is string => !!v);
  const links = new Map<string, { preview: string | null; download: string | null }>();
  if (thumbIds.length) {
    const { data: objs } = await service.from("storage_objects").select("id, bucket, path").in("id", thumbIds);
    await Promise.all(
      (objs ?? []).map(async (o) => {
        const [p, d] = await Promise.all([service.storage.from(o.bucket).createSignedUrl(o.path, 900), service.storage.from(o.bucket).createSignedUrl(o.path, 900, { download: true })]);
        links.set(o.id, { preview: p.data?.signedUrl ?? null, download: d.data?.signedUrl ?? null });
      }),
    );
  }
  return {
    id: run.id,
    topic: run.topic,
    status: run.status as TrendRunStatus,
    canWriteScripts: trends.length > 0 && canWriteScripts({ status: run.status, errorCode: run.error_code }),
    errorCode: run.error_code,
    sourceStatus: youtubeExpired(run.youtube_found_at, now) ? { ...sourceStatus, youtube: "removed" } : sourceStatus,
    trends,
    style: (run.style ?? null) as unknown as TrendStyle | null,
    createdAt: run.created_at,
    confirmedAt: run.confirmed_at,
    outputs: (outputs ?? []).map((o) => ({
      id: o.id,
      kind: o.kind as "reel" | "video",
      sequence: o.sequence,
      script: (o.script ?? null) as unknown as TrendOutputView["script"],
      renderStatus: o.render_status as RenderStatus,
      step: o.render_step,
      steps: o.render_steps,
      durationS: o.duration_s,
      targetS: clipSeconds(o.render_steps),
      hasMedia: !!o.media_object_id,
      downloadedAt: o.downloaded_at,
      mediaRemovedAt: o.media_removed_at,
      errorCode: o.error_code,
      thumbnails: o.trend_thumbnails
        .sort((a, b) => a.sequence - b.sequence)
        .map((t) => ({ id: t.id, sequence: t.sequence, concept: t.concept, status: t.status, previewUrl: t.storage_object_id ? (links.get(t.storage_object_id)?.preview ?? null) : null, downloadUrl: t.storage_object_id ? (links.get(t.storage_object_id)?.download ?? null) : null })),
    })),
  };
}

/** A short-lived download link for a rendered video; the first download starts the one-day countdown to removal. */
export async function trendDownloadLink(db: Db, service: Db, creatorId: string, outputId: string, now = Date.now()): Promise<{ url: string; fileName: string }> {
  const { data: o } = await db.from("trend_outputs").select("id, kind, sequence, media_object_id, downloaded_at, trend_runs(topic)").eq("id", outputId).maybeSingle();
  if (!o) throw new DomainError("not_found", "We couldn't find that video.");
  if (!o.media_object_id) throw new DomainError("not_found", "This video isn't here any more. Its script, caption and tags are still here.");
  const { data: obj } = await service.from("storage_objects").select("bucket, path").eq("id", o.media_object_id).eq("creator_id", creatorId).maybeSingle();
  if (!obj) throw new DomainError("not_found", "This video isn't here any more.");
  const fileName = `${fileSlug(o.trend_runs?.topic ?? "trend", o.kind as "reel" | "video", o.sequence)}.mp4`;
  const s = await service.storage.from(obj.bucket).createSignedUrl(obj.path, 600, { download: fileName });
  if (!s.data?.signedUrl) throw new DomainError("internal", "The download link couldn't be made.", { cause: s.error });
  if (!o.downloaded_at) await service.from("trend_outputs").update({ downloaded_at: iso(now) }).eq("id", o.id).eq("creator_id", creatorId).is("downloaded_at", null);
  return { url: s.data.signedUrl, fileName };
}

/** Delete a run with everything stored for it (videos and thumbnails), so no file is left behind. */
export async function deleteTrendRun(db: Db, service: Db, creatorId: string, runId: string): Promise<void> {
  const { data: run } = await db.from("trend_runs").select("id").eq("id", runId).maybeSingle();
  if (!run) throw new DomainError("not_found", "We couldn't find that topic.");
  const { data: outputs } = await service.from("trend_outputs").select("media_object_id, trend_thumbnails(storage_object_id)").eq("run_id", runId).eq("creator_id", creatorId);
  const ids = (outputs ?? []).flatMap((o) => [o.media_object_id, ...o.trend_thumbnails.map((t) => t.storage_object_id)]).filter((v): v is string => !!v);
  await removeObjects(service, ids);
  const del = await service.from("trend_runs").delete().eq("id", runId).eq("creator_id", creatorId);
  if (del.error) throw new DomainError("internal", "That topic couldn't be deleted.", { cause: del.error });
}

