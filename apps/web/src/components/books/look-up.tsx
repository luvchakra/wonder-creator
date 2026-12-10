"use client";
import { Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { Definition } from "@/lib/books/dictionary";
import type { READER_THEMES } from "./reader-types";

type Theme = (typeof READER_THEMES)[keyof typeof READER_THEMES];
type Answer = { state: "loading" } | { state: "found"; def: Definition } | { state: "none" } | { state: "error"; message: string };

/**
 * Look up (docs/books.md › Reader): a word's meaning in a small card above the page, like a dictionary on an
 * e-reader. One word at a time; the card closes on a page turn, Escape, or its close button.
 */
export function LookUp({ word, theme: t, onClose }: { word: string; theme: Theme; onClose(): void }) {
  const [answer, setAnswer] = useState<Answer>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctl = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new word starts a new lookup
    setAnswer({ state: "loading" });
    fetch(`/api/v1/books/define?word=${encodeURIComponent(word)}`, { signal: ctl.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!r.ok) throw new Error(body?.error?.message ?? "We couldn't look that up.");
        setAnswer(body?.found ? { state: "found", def: body as Definition } : { state: "none" });
      })
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setAnswer({ state: "error", message: e instanceof Error && e.message !== "Failed to fetch" ? e.message : "We couldn't reach the dictionary. Check your connection." });
      });
    return () => ctl.abort();
  }, [word, attempt]);

  return (
    <section
      aria-label={`Meaning of ${word}`}
      aria-live="polite"
      className="absolute inset-x-3 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-h-[min(60vh,26rem)] max-w-[28rem] overflow-y-auto rounded-2xl border px-4 pb-3 pt-2 shadow-[0_18px_44px_-16px_rgb(0_0_0/0.45)]"
      style={{ background: t.dark ? "#211f2d" : "#ffffff", borderColor: t.line, color: t.ink }}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 pt-2">
          <h2 className="font-display text-[22px] leading-tight">{answer.state === "found" ? answer.def.word : word}</h2>
          {answer.state === "found" && answer.def.phonetic ? <p className="text-[13px]" style={{ color: t.muted }}>{answer.def.phonetic}</p> : null}
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-current/10">
          <X className="size-5" aria-hidden />
        </button>
      </div>

      {answer.state === "loading" ? (
        <p className="mt-2 flex items-center gap-2 text-[14px]" style={{ color: t.muted }}>
          <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> Looking it up…
        </p>
      ) : null}
      {answer.state === "none" ? (
        <p className="mt-2 text-[14px]" style={{ color: t.muted }}>
          No definition found for &ldquo;{word}&rdquo;.
        </p>
      ) : null}
      {answer.state === "error" ? (
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-[14px]" style={{ color: t.muted }}>{answer.message}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-[14px] font-medium hover:bg-current/5" style={{ borderColor: t.line }}>
            Try again
          </button>
        </div>
      ) : null}
      {answer.state === "found" ? (
        <>
          <ol className="mt-2 space-y-2">
            {answer.def.senses.map((s, i) => (
              <li key={i} className="text-[14px] leading-snug">
                {s.partOfSpeech ? <span className="mr-1.5 font-display italic" style={{ color: t.muted }}>{s.partOfSpeech}</span> : null}
                {s.definition}
                {s.example ? <span className="mt-0.5 block text-[13px] italic" style={{ color: t.muted }}>&ldquo;{s.example}&rdquo;</span> : null}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[12px]" style={{ color: t.muted }}>
            From{" "}
            <a href={answer.def.source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
              {answer.def.source.name}
            </a>{" "}
            (CC BY-SA)
          </p>
        </>
      ) : null}
    </section>
  );
}
