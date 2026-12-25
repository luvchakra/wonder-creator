"use client";
import type { TrendRunSummary } from "@wonder/creator-brain";
import { Badge, BACKGROUNDS, Button, EmptyState, Input } from "@wonder/ui";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { IN_PROGRESS, RUN_LABEL } from "./labels";

interface Connected {
  youtube: boolean;
  instagram: boolean;
  video: boolean;
  thumbnails: boolean;
}

const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

/**
 * The topic box (the page's one dominant action) and the creator's earlier runs. What isn't connected is said plainly
 * before anything starts: no trends without YouTube or Instagram; scripts but no videos without video creation.
 */
export function TrendsHome({ runs, connected }: { runs: TrendRunSummary[]; connected: Connected }) {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSearch = connected.youtube || connected.instagram;

  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (topic.trim().length < 2) return setError("Give a topic of at least two letters.");
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ run: { id: string } }>("/api/v1/trend-runs", { method: "POST", json: { topic: topic.trim() } });
      router.push(`/trends/${res.run.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const notes = [
    !canSearch ? "YouTube and Instagram aren't connected yet, so trends can't be found." : !connected.youtube ? "YouTube isn't connected: only Instagram is searched." : !connected.instagram ? "Instagram isn't connected: only YouTube is searched." : null,
    canSearch && !connected.video ? "Video creation isn't connected: you can have scripts, captions and tags written, but no videos." : null,
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-6">
      <form onSubmit={start} className="relative overflow-hidden rounded-2xl border border-border-soft bg-[image:var(--gradient-card)] p-3 shadow-[var(--shadow-card)] sm:p-4">
        {/* Supplied brand background, faint and decorative. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BACKGROUNDS.studioDesk} alt="" aria-hidden width={1600} height={900} loading="lazy" decoding="async" className="pointer-events-none absolute inset-0 size-full object-cover opacity-[0.12]" />
        <div className="relative">
          <label htmlFor="trend-topic" className="font-display text-[17px] text-ink">
            What’s your topic?
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input id="trend-topic" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={120} placeholder="e.g. 5-minute breakfasts, street photography, Goa on a budget" autoComplete="off" className="shrink-0 sm:flex-1" aria-describedby={notes.length ? "trend-notes" : undefined} />
            <Button type="submit" loading={busy} disabled={!canSearch} className="self-start sm:self-auto">
              Find trends
            </Button>
          </div>
          <p className="mt-2 text-[12.5px] text-ink-subtle">Finding trends is free. Writing scripts is marked paid because the AI behind it costs money. Wonder Creator doesn’t charge you for it; if you use your own AI key, its provider does. You see the cost first.</p>
          {notes.length ? (
            <ul id="trend-notes" className="mt-2 space-y-1 text-[13px] text-ink-muted">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          ) : null}
          {error ? (
            <p role="alert" className="mt-2 text-sm text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </form>

      <section aria-labelledby="trend-runs">
        <h2 id="trend-runs" className="mb-2 text-[16px] font-semibold text-ink">
          Your topics
        </h2>
        {runs.length ? (
          <ul className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface">
            {runs.map((r) => (
              <li key={r.id}>
                <Link href={`/trends/${r.id}`} className="flex min-h-12 items-center gap-3 px-3 py-2 hover:bg-accent-softer">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-[15px] text-ink">{r.topic}</span>
                    <span className="block text-[12px] text-ink-subtle">{dateFmt.format(new Date(r.createdAt))}</span>
                  </span>
                  <Badge tone={r.status === "ready" ? "success" : r.status === "failed" ? "danger" : r.status === "awaiting_confirmation" || r.status === "found" ? "accent" : IN_PROGRESS.has(r.status) ? "warning" : "neutral"}>{RUN_LABEL[r.status]}</Badge>
                  <ChevronRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No topics yet" body="Each topic you search is kept here with what was trending, and any scripts you have written." />
        )}
      </section>
    </div>
  );
}
