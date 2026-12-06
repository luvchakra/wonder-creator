"use client";
import type { TrendOutputView, TrendRunView } from "@wonder/creator-brain";
import { Badge, Button, ConfirmDialog, ErrorState, Skeleton, cn } from "@wonder/ui";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import { api, errorMessage } from "@/lib/client";
import { usePoll } from "@/lib/use-poll";
import { IN_PROGRESS, RENDER_LABEL, RUN_LABEL, runError } from "../labels";

interface Connected {
  youtube: boolean;
  instagram: boolean;
  video: boolean;
  thumbnails: boolean;
}

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const STALL_MS = 5 * 60_000;

function busyNow(run: TrendRunView): boolean {
  return IN_PROGRESS.has(run.status) || run.outputs.some((o) => o.thumbnails.some((t) => t.status === "queued"));
}

const outputName = (o: TrendOutputView) => (o.kind === "video" ? "YouTube video" : `Reel ${o.sequence + 1}`);

/**
 * One Trend Kit run (docs/trend-kit.md). The dominant action follows the run: nothing while it works, "Make the rest"
 * once the first Reel is ready, then a Download on each finished video. Everything needed to upload by hand — title,
 * caption or description, hashtags, tags — sits beside each video with a Copy button. Polls only while work is going on.
 */
export function TrendRun({ initial, connected }: { initial: TrendRunView; connected: Connected }) {
  const router = useRouter();
  const [run, setRun] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [stalled, setStalled] = useState(false);
  const progress = useRef({ sig: "", at: 0 });

  const active = busyNow(run);
  usePoll(
    async () => {
      const res = await api<{ run: TrendRunView }>(`/api/v1/trend-runs/${run.id}`);
      setRun(res.run);
      // Nothing has moved for a while: the background hand-over may have broken. Offer "Continue".
      const sig = JSON.stringify([res.run.status, res.run.outputs.map((o) => [o.renderStatus, o.step]), res.run.outputs.flatMap((o) => o.thumbnails.map((t) => t.status))]);
      if (sig !== progress.current.sig || !progress.current.at) progress.current = { sig, at: Date.now() };
      setStalled(busyNow(res.run) && Date.now() - progress.current.at > STALL_MS);
    },
    5_000,
    active,
    { backoff: true, maxMs: 20_000 },
  );

  async function confirm() {
    setConfirming(true);
    setError(null);
    try {
      await api(`/api/v1/trend-runs/${run.id}/confirm`, { method: "POST" });
      setRun((r) => ({ ...r, status: "rendering", outputs: r.outputs.map((o) => (o.renderStatus === "waiting" ? { ...o, renderStatus: connected.video ? "queued" : "not_connected" } : o)) }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setConfirming(false);
    }
  }

  async function resume() {
    setError(null);
    try {
      await api(`/api/v1/trend-runs/${run.id}/continue`, { method: "POST" });
      progress.current = { sig: progress.current.sig, at: Date.now() };
      setStalled(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await api(`/api/v1/trend-runs/${run.id}`, { method: "DELETE" });
      router.push("/trends");
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
      setDeleting(false);
      setDeleteOpen(false);
    }
  }

  const reelsLeft = run.outputs.filter((o) => o.sequence > 0);
  const readyCount = reelsLeft.filter((o) => o.renderStatus === "ready" || o.renderStatus === "removed").length;

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-10">
      <BackLink home="/trends" homeLabel="From what's trending" />
      <header>
        <h1 className="font-display text-[26px] leading-tight text-ink sm:text-[34px]">{run.topic}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-subtle">
          <Badge tone={run.status === "ready" ? "success" : run.status === "failed" ? "danger" : run.status === "awaiting_confirmation" ? "accent" : "warning"}>{RUN_LABEL[run.status]}</Badge>
          <span>{dateFmt.format(new Date(run.createdAt))}</span>
          {run.trends.length ? <span>· {run.trends.length} trending {run.trends.length === 1 ? "video" : "videos"} studied</span> : null}
        </p>
      </header>

      <StatusPanel run={run} connected={connected} confirming={confirming} onConfirm={confirm} readyCount={readyCount} total={reelsLeft.length} />
      {stalled ? (
        <p className="text-[13px] text-ink-muted">
          Nothing has moved for a few minutes.{" "}
          <button type="button" onClick={() => void resume()} className="inline-flex min-h-11 items-center font-medium text-accent-ink underline-offset-4 hover:underline">
            Continue
          </button>
        </p>
      ) : null}
      {error ? <ErrorState title="That didn't work" body={error} /> : null}

      {run.style || run.trends.length ? (
        <section className="overflow-hidden rounded-2xl border border-border-soft bg-surface">
          {run.style ? (
            <details className="group border-b border-border-soft last:border-b-0">
              <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 px-3 text-[15px] font-semibold text-ink">
                How the trending videos are made
                <span className="text-[12px] font-normal text-ink-subtle group-open:hidden">Show</span>
              </summary>
              <div className="space-y-2 px-3 pb-3 text-[14px] text-ink-muted">
                <p className="font-display italic text-ink">{run.style.summary}</p>
                <dl className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[8rem_1fr]">
                  {(
                    [
                      ["Hook", run.style.hook],
                      ["Pacing", run.style.pacing],
                      ["Look", run.style.visuals],
                      ["On-screen text", run.style.onScreenText],
                      ["Voice", run.style.voice],
                      ["Music", run.style.music],
                      ["Sound effects", run.style.soundEffects],
                      ["Captions", run.style.captionStyle],
                    ] as const
                  ).map(([k, v]) =>
                    v ? (
                      <div key={k} className="contents">
                        <dt className="text-[12.5px] font-medium text-ink-subtle">{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
                <p className="text-[12px] text-ink-subtle">Only the way they’re made is used. Their words, footage, music and people are never copied; music is original, in the same feel.</p>
              </div>
            </details>
          ) : null}
          {run.trends.length ? (
            <details className="group">
              <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 px-3 text-[15px] font-semibold text-ink">
                Trending now ({run.trends.length})
                <span className="text-[12px] font-normal text-ink-subtle group-open:hidden">Show</span>
              </summary>
              <ul className="divide-y divide-border-soft border-t border-border-soft">
                {run.trends.map((t) => (
                  <li key={`${t.platform}-${t.id}`}>
                    <a href={t.url} target="_blank" rel="noopener noreferrer nofollow" className="flex min-h-12 items-center gap-3 px-3 py-2 hover:bg-accent-softer">
                      <Badge tone="neutral">{t.platform === "youtube" ? (t.format === "short" ? "YouTube Short" : "YouTube") : "Instagram Reel"}</Badge>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] text-ink">{t.title}</span>
                        <span className="block text-[12px] text-ink-subtle">
                          {[t.channel, t.views !== null ? `${compact.format(t.views)} views` : null, t.durationS !== null ? `${Math.floor(t.durationS / 60)}:${String(t.durationS % 60).padStart(2, "0")}` : null].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <ExternalLink className="size-4 shrink-0 text-ink-subtle" aria-label="Opens in a new tab" />
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
      ) : null}

      {run.outputs.length ? (
        <div className="space-y-4">
          {run.outputs.map((o) => (
            <OutputCard key={o.id} o={o} onError={setError} />
          ))}
        </div>
      ) : null}

      {!IN_PROGRESS.has(run.status) ? (
        <p className="pt-2 text-[13px] text-ink-subtle">
          <button type="button" onClick={() => setDeleteOpen(true)} className="inline-flex min-h-11 items-center font-medium text-danger underline-offset-4 hover:underline">
            Delete this run
          </button>
        </p>
      ) : null}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this run?"
        body="Its scripts, captions, tags, thumbnails and any videos not yet removed are deleted for good. Videos you've already downloaded stay on your device."
        confirmLabel="Delete run"
        destructive
        busy={deleting}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

function StatusPanel({ run, connected, confirming, onConfirm, readyCount, total }: { run: TrendRunView; connected: Connected; confirming: boolean; onConfirm: () => void; readyCount: number; total: number }) {
  const first = run.outputs.find((o) => o.sequence === 0);
  const box = "rounded-2xl border border-border-soft bg-[image:var(--gradient-card)] p-3 shadow-[var(--shadow-card)] sm:p-4";
  if (run.status === "discovering" || run.status === "writing") {
    return (
      <div className={box} aria-live="polite">
        <p className="text-[14px] text-ink">{run.trends.length ? "Learning how they're made and writing your scripts…" : "Finding what's trending on YouTube and Instagram…"}</p>
        <div className="mt-3 space-y-2" aria-hidden>
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
    );
  }
  if (run.status === "failed") return <ErrorState title="This run didn't finish" body={runError(run.errorCode)} />;
  if (run.status === "first_reel") {
    return (
      <div className={box} aria-live="polite">
        <p className="text-[14px] text-ink">Making Reel 1{first ? ` — clip ${Math.min(first.step + 1, first.steps)} of ${first.steps}` : ""}…</p>
        <p className="mt-1 text-[12.5px] text-ink-subtle">Each clip takes a minute or two. You can leave this page; the run carries on.</p>
      </div>
    );
  }
  if (run.status === "awaiting_confirmation") {
    return (
      <div className={cn(box, "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between")}>
        <div>
          <p className="font-display text-[17px] text-ink">{first?.renderStatus === "ready" ? "Reel 1 is ready. Make the rest?" : "Your scripts are ready. Make the rest?"}</p>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            {connected.video ? "The other two Reels, the YouTube video and two thumbnails for it. This takes a while." : "Video creation isn't connected, so only the two thumbnails are made. The scripts are below."}
          </p>
        </div>
        <Button onClick={onConfirm} loading={confirming} className="shrink-0 self-start sm:self-auto">
          Make the rest
        </Button>
      </div>
    );
  }
  if (run.status === "rendering") {
    return (
      <div className={box} aria-live="polite">
        <p className="text-[14px] text-ink">
          Making the rest — {readyCount} of {total} ready.
        </p>
        <p className="mt-1 text-[12.5px] text-ink-subtle">You can leave this page; the run carries on.</p>
      </div>
    );
  }
  return (
    <div className={box}>
      <p className="text-[14px] text-ink">Everything is made. Download each video and upload it on YouTube or Instagram with its title, caption and tags.</p>
      <p className="mt-1 text-[12.5px] text-ink-subtle">Videos are removed from Wonder Creator about a day after you first download them (or after 7 days). The scripts, captions, tags and thumbnails stay here.</p>
    </div>
  );
}

function CopyRow({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the text stays selectable */
    }
  }
  return (
    <div className="flex items-start gap-2 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-medium text-ink-subtle">{label}</p>
        <p className={cn("select-text text-[14px] text-ink", multiline ? "whitespace-pre-line" : "break-words")}>{value}</p>
      </div>
      <button type="button" onClick={() => void copy()} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-black/[0.04]" aria-label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}>
        {copied ? <Check className="size-4 text-success-ink" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      </button>
    </div>
  );
}

function OutputCard({ o, onError }: { o: TrendOutputView; onError: (e: string) => void }) {
  const [busy, setBusy] = useState(false);
  const s = o.script;
  const isVideo = o.kind === "video";
  const rendering = o.renderStatus === "queued" || o.renderStatus === "rendering";

  async function download() {
    setBusy(true);
    try {
      const res = await api<{ url: string }>(`/api/v1/trend-outputs/${o.id}/download`, { method: "POST" });
      window.location.assign(res.url);
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const tone = o.renderStatus === "ready" ? "success" : o.renderStatus === "failed" ? "danger" : rendering ? "warning" : "neutral";
  return (
    <article className="overflow-hidden rounded-2xl border border-border-soft bg-[image:var(--gradient-card)] shadow-[var(--shadow-card)]" aria-labelledby={`out-${o.id}`}>
      <div className="flex flex-wrap items-start gap-3 p-3 sm:p-4">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium uppercase tracking-wide text-ink-subtle">
            {outputName(o)} · {isVideo ? "16:9" : "9:16"} · about {o.durationS ?? o.targetS}s
          </p>
          <h2 id={`out-${o.id}`} className="mt-0.5 font-display text-[19px] leading-snug text-ink">
            {s?.title ?? outputName(o)}
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-muted">
            <Badge tone={tone}>{RENDER_LABEL[o.renderStatus]}</Badge>
            {rendering && o.renderStatus === "rendering" ? <span>Clip {Math.min(o.step + 1, o.steps)} of {o.steps}</span> : null}
            {o.downloadedAt && o.hasMedia ? <span>Downloaded · removed from here within a day</span> : null}
          </p>
        </div>
        {o.hasMedia ? (
          <Button variant="secondary" size="sm" loading={busy} onClick={() => void download()}>
            <Download className="size-4" aria-hidden /> Download
          </Button>
        ) : null}
      </div>

      {isVideo && o.thumbnails.length ? (
        <div className="grid max-w-xl grid-cols-2 gap-2 px-3 pb-3 sm:px-4">
          {o.thumbnails.map((t) => (
            <figure key={t.id} className="min-w-0">
              <div className="relative aspect-video overflow-hidden rounded-xl bg-surface-muted">
                {t.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.previewUrl} alt={`Thumbnail ${t.sequence + 1}: ${t.concept}`} width={640} height={360} loading="lazy" decoding="async" className="size-full object-cover" />
                ) : (
                  <p className="flex size-full items-center justify-center p-2 text-center font-display text-[13px] italic text-ink-muted">{t.status === "queued" ? "Painting thumbnail…" : t.status === "not_connected" ? "Image creation isn't connected" : t.status === "failed" ? "This thumbnail couldn't be made" : t.concept}</p>
                )}
              </div>
              <figcaption className="mt-1 flex items-center justify-between gap-1 text-[12px] text-ink-subtle">
                <span className="truncate">Thumbnail {t.sequence + 1}</span>
                {t.downloadUrl ? (
                  <a href={t.downloadUrl} className="inline-flex min-h-11 items-center gap-1 font-medium text-accent-ink" aria-label={`Download thumbnail ${t.sequence + 1}`}>
                    <Download className="size-3.5" aria-hidden /> JPG
                  </a>
                ) : null}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : null}

      {s ? (
        <div className="divide-y divide-border-soft border-t border-border-soft bg-surface/70 px-3 sm:px-4">
          <CopyRow label="Title" value={s.title} />
          {isVideo ? <CopyRow label="Description" value={s.description ?? ""} multiline /> : <CopyRow label="Caption" value={s.caption} multiline />}
          <CopyRow label="Hashtags" value={s.hashtags.map((h) => `#${h}`).join(" ")} />
          <CopyRow label="Tags" value={s.tags.join(", ")} />
          <details className="group py-1">
            <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-medium text-accent-ink">Script ({s.scenes.length} scenes)</summary>
            <p className="pb-2 text-[13px] italic text-ink-muted">Hook: {s.hook}</p>
            <ol className="space-y-2 pb-3">
              {s.scenes.map((sc, i) => (
                <li key={i} className="text-[13px] text-ink-muted">
                  <span className="font-medium text-ink">
                    {i + 1}. {sc.visual}
                  </span>
                  {sc.onScreenText ? <span className="block">On screen: “{sc.onScreenText}”</span> : null}
                  {sc.voiceover ? <span className="block">Voice: “{sc.voiceover}”</span> : null}
                  {sc.sound ? <span className="block">Sound: {sc.sound}</span> : null}
                </li>
              ))}
            </ol>
          </details>
        </div>
      ) : null}
    </article>
  );
}
