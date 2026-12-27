"use client";
import { Button, buttonClasses } from "@wonder/ui";
import { FolderInput, Loader2 } from "lucide-react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/client";

/** Bring in a reference book saved with "Save a copy". Its files go up from here, so the page stays open until it's done. */
export function BringInBook() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ id: string; skipped: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = !!progress;

  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  async function bring(file: File) {
    setError(null);
    setResult(null);
    setProgress({ done: 0, total: 0 });
    try {
      const { bringInBook } = await import("@/lib/video-books/saved-book");
      const made = await bringInBook(file, (done, total) => setProgress({ done, total }));
      if (made.skipped.length) setResult(made);
      else router.push(`/video-books/${made.id}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="max-w-xl">
      {progress ? (
        <div role="status" className="rounded-2xl bg-accent-softer px-3 py-2.5 text-[14px] text-ink">
          <p className="flex items-center gap-2.5">
            <Loader2 className="size-4 shrink-0 text-accent motion-safe:animate-spin" aria-hidden />
            {progress.total ? `Bringing in your book: ${progress.done} of ${progress.total} files. Keep this page open.` : "Opening your saved book…"}
          </p>
          {progress.total ? <progress value={progress.done} max={progress.total} aria-label="Files brought in" className="mt-2 block h-1.5 w-full accent-[var(--color-accent)]" /> : null}
        </div>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => input.current?.click()}>
          <FolderInput className="size-4" aria-hidden /> Bring in a saved book
        </Button>
      )}
      <input
        ref={input}
        type="file"
        hidden
        accept=".zip,application/zip"
        aria-label="Bring in a saved book"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void bring(file);
        }}
      />
      {result ? (
        <div role="alert" className="mt-2 rounded-2xl border border-border-soft bg-surface p-3 text-[14px] text-ink">
          <p>Your book is here, but {result.skipped.length === 1 ? "one file" : `${result.skipped.length} files`} couldn’t be added:</p>
          <ul className="mt-1 max-h-40 overflow-y-auto text-[13px] text-ink-muted">
            {result.skipped.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
          <Link href={`/video-books/${result.id}`} className={buttonClasses({ size: "sm", className: "mt-2" })}>
            Open the book
          </Link>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
