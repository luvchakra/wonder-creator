"use client";
import { AppName, BACKGROUNDS, Button, Input } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

export interface TrendsConnected {
  youtube: boolean;
  instagram: boolean;
  video: boolean;
  thumbnails: boolean;
}

/**
 * Starting from what's trending (docs/trend-kit.md): the topic box. What isn't connected is said plainly before anything
 * starts: no trends without YouTube or Instagram; scripts but no videos without video creation.
 */
export function TrendSearch({ connected }: { connected: TrendsConnected }) {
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
        <p className="mt-2 text-[12.5px] text-ink-subtle">Finding trends is free. Writing scripts is marked paid because the AI behind it costs money. <AppName /> doesn’t charge you for it; if you use your own AI key, its provider does. You see the cost first.</p>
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
  );
}
