"use client";
import { Badge, ConfirmDialog, IconButton, Input } from "@wonder/ui";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import type { BookMedia } from "@/lib/video-books/types";
import { MEDIA_MAX_MB } from "@/lib/video-books/upload";
import { FileDrop } from "./file-drop";

const when = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** The video so far: every cut the creator brings back, newest first and ready to play; older ones fold away. */
export function Cuts({ bookId, cuts, onChange }: { bookId: string; cuts: BookMedia[]; onChange: () => Promise<void> }) {
  const [removing, setRemoving] = useState<BookMedia | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latest, ...older] = cuts;
  const run = async (task: () => Promise<unknown>) => {
    setError(null);
    try {
      await task();
      await onChange();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const body = (c: BookMedia, n: number) => (
    <>
      {c.src ? <video controls playsInline preload="metadata" src={c.src} aria-label={c.name || `Cut ${n}`} className="aspect-video w-full rounded-2xl bg-black" /> : null}
      <div className="mt-2 flex items-center gap-2">
        <Input
          key={c.notes}
          defaultValue={c.notes}
          maxLength={1000}
          aria-label={`What changed in cut ${n}`}
          placeholder="What changed in this cut?"
          onBlur={(e) => {
            const notes = e.target.value.trim();
            if (notes !== c.notes) void run(() => api(`/api/v1/video-book-media/${c.id}`, { method: "PATCH", json: { notes } }));
          }}
        />
        <IconButton label={`Delete cut ${n}`} onClick={() => setRemoving(c)}>
          <Trash2 className="size-4" aria-hidden />
        </IconButton>
      </div>
    </>
  );
  return (
    <section aria-label="Your cuts" className="mt-2 max-w-3xl space-y-3">
      <p className="text-[14px] text-ink-muted">Put your video together in any editor, then keep each version here. The newest is on top.</p>
      {latest ? (
        <article>
          <h2 className="mb-2 flex items-center gap-2 font-display text-[18px] text-ink">
            Cut {cuts.length} <Badge tone="accent">Latest</Badge>
            <span className="font-sans text-[12.5px] text-ink-muted" suppressHydrationWarning>
              {when.format(new Date(latest.createdAt))}
            </span>
          </h2>
          {body(latest, cuts.length)}
        </article>
      ) : null}
      <FileDrop bookId={bookId} itemId={null} accept="video/*" multiple={false} label={`${latest ? "Add a new cut" : "Add your first cut"} (up to ${MEDIA_MAX_MB} MB)`} onDone={onChange} />
      {older.length ? (
        <div className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface">
          {older.map((c, i) => (
            <details key={c.id} className="px-3">
              <summary className="flex min-h-12 cursor-pointer items-center gap-3 text-[14px] text-ink">
                <span className="font-medium">Cut {older.length - i}</span>
                <span className="min-w-0 flex-1 truncate text-ink-muted">{c.notes || c.name}</span>
              </summary>
              <div className="pb-3">{body(c, older.length - i)}</div>
            </details>
          ))}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Delete this cut?"
        body="The video file is deleted for good."
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={async () => {
          if (!removing) return;
          setBusy(true);
          await run(() => api(`/api/v1/video-book-media/${removing.id}`, { method: "DELETE" }));
          setBusy(false);
          setRemoving(null);
        }}
      />
    </section>
  );
}
