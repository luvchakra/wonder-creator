"use client";
import { KIT, cn } from "@wonder/ui";
import { ChevronLeft, ChevronRight, List, Loader2, Minus, Plus, Type, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import type { BookFormat } from "@/lib/books/formats";
import { DEFAULT_PREFS, READER_FONTS, READER_THEMES, SIZE_MAX, SIZE_MIN, SIZE_STEP, cleanPrefs, type ReaderFont, type ReaderHandle, type ReaderPrefs, type ReaderState, type ReaderTheme, type TocItem } from "./reader-types";

/**
 * The reader (docs/books.md › Reader): a book, full screen, and nothing else — like a Kindle page. It covers the app
 * chrome instead of leaving the app layout, so music keeps playing. Tap or click the middle to show the bars; the
 * edges, a swipe, or the arrow keys turn the page. Paper, text size and typeface are the reader's own and remembered
 * on the device; the place in the book is saved to the shelf. Each format's engine loads only when that format opens.
 */
const Opening = () => null;
const EpubView = dynamic(() => import("./reader-epub"), { ssr: false, loading: Opening });
const PdfView = dynamic(() => import("./reader-pdf"), { ssr: false, loading: Opening });
const FlowView = dynamic(() => import("./reader-flow"), { ssr: false, loading: Opening });

const PREFS_KEY = "wc.reader.prefs";
const pct = (p: number) => `${Math.round(p * 100)}%`;

export function Reader({ id, title, author, format, fileUrl, position, progress }: { id: string; title: string; author: string | null; format: BookFormat; fileUrl: string | null; position: string | null; progress: number }) {
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<string | null>(fileUrl ? null : "We couldn't find this book's file.");
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [prefs, setPrefs] = useState<ReaderPrefs>(DEFAULT_PREFS);
  const [bars, setBars] = useState(true);
  const [panel, setPanel] = useState<"none" | "contents" | "display">("none");
  const [toc, setToc] = useState<TocItem[]>([]);
  const [state, setState] = useState<ReaderState>({ progress, position: position ?? "", label: "" });
  const handle = useRef<ReaderHandle | null>(null);
  // Where the book opens: fixed for this visit, so saving the place never restarts the view.
  const [start] = useState({ position, progress });
  const t = READER_THEMES[prefs.theme];

  // The device's reading preferences.
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the device after hydration
      setPrefs(cleanPrefs(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null")));
    } catch {
      /* defaults */
    }
  }, []);
  const change = (patch: Partial<ReaderPrefs>) =>
    setPrefs((p) => {
      const next = cleanPrefs({ ...p, ...patch });
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* private mode: this visit only */
      }
      return next;
    });

  // The file itself, straight from storage through a short-lived link.
  useEffect(() => {
    if (!fileUrl) return;
    const ctl = new AbortController();
    fetch(fileUrl, { signal: ctl.signal })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("fetch"))))
      .then((b) => setBytes(new Uint8Array(b)))
      .catch(() => !ctl.signal.aborted && setError("We couldn't load this book. Check your connection and try again."));
    return () => ctl.abort();
  }, [fileUrl, attempt]);

  // Keep the place: a moment after each turn, and when the page is left.
  const saved = useRef(position ?? "");
  const pending = useRef<ReaderState | null>(null);
  const flush = useCallback(() => {
    const s = pending.current;
    if (!s || !s.position || s.position === saved.current) return;
    saved.current = s.position;
    pending.current = null;
    void fetch(`/api/v1/books/${id}`, { method: "PATCH", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ position: s.position, progress: Math.round(s.progress * 10000) / 10000 }) }).catch(() => undefined);
  }, [id]);
  useEffect(() => {
    if (!ready) return;
    pending.current = state;
    const timer = setTimeout(flush, 1500);
    return () => clearTimeout(timer);
  }, [state, ready, flush]);
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  const panelRef = useRef(panel);
  useEffect(() => {
    panelRef.current = panel;
  }, [panel]);

  const turn = useCallback((dir: 1 | -1) => {
    if (dir > 0) handle.current?.next();
    else handle.current?.prev();
    setBars(false);
    setPanel("none");
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(input|textarea|select)$/i.test(el.tagName)) return;
      if (e.key === "Escape") {
        // Escape closes what is open; with nothing open it shows or hides the bars.
        if (panelRef.current !== "none") setPanel("none");
        else setBars((b) => !b);
        return;
      }
      if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && !e.shiftKey && el?.tagName !== "BUTTON" && el?.tagName !== "A")) {
        e.preventDefault();
        turn(1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp" || (e.key === " " && e.shiftKey && el?.tagName !== "BUTTON" && el?.tagName !== "A")) {
        e.preventDefault();
        turn(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [turn]);

  const register = useCallback((h: ReaderHandle | null) => {
    handle.current = h;
  }, []);

  const onTap = useCallback(() => {
    setPanel("none");
    setBars((b) => !b);
  }, []);
  const onReady = useCallback(() => setReady(true), []);

  const barBase = "absolute inset-x-0 z-20 motion-safe:transition-[opacity,transform] motion-safe:duration-200 focus-within:translate-y-0 focus-within:opacity-100";
  const barSurface = { background: t.dark ? "rgb(28 26 38 / 0.94)" : "rgb(255 255 255 / 0.9)", borderColor: t.line, color: t.ink };
  const iconBtn = "inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-current";
  const shown = bars || panel !== "none" || !ready;

  return (
    <div className="fixed inset-0 z-[70] select-none overflow-hidden" style={{ background: t.bg, color: t.ink }} data-reader-theme={prefs.theme}>
      {t.grain ? <div aria-hidden className="pointer-events-none absolute inset-0 opacity-60 mix-blend-multiply" style={{ backgroundImage: `url(${KIT.texture.texturePaper.svg})`, backgroundSize: "512px" }} /> : null}

      {/* The page. Its margins never move when the bars come and go. */}
      <main className="absolute inset-x-0 bottom-[calc(2.5rem+env(safe-area-inset-bottom))] top-[calc(3rem+env(safe-area-inset-top))] select-text">
        <div className={cn("mx-auto size-full", format === "pdf" ? "max-w-[1100px] px-0 sm:px-4" : "max-w-[1180px] px-5 sm:px-10")}>
          {bytes && !error && format === "epub" ? <EpubView bytes={bytes} start={start.position} startProgress={start.progress} prefs={prefs} register={register} onState={setState} onToc={setToc} onTap={onTap} onReady={onReady} onError={setError} /> : null}
          {bytes && !error && format === "pdf" ? <PdfView bytes={bytes} start={start.position} startProgress={start.progress} prefs={prefs} register={register} onState={setState} onToc={setToc} onTap={onTap} onReady={onReady} onError={setError} /> : null}
          {bytes && !error && (format === "txt" || format === "docx") ? <FlowView bytes={bytes} start={start.position} startProgress={start.progress} prefs={prefs} register={register} onState={setState} onToc={setToc} onTap={onTap} onReady={onReady} onError={setError} format={format} /> : null}
        </div>
      </main>

      {!ready && !error ? (
        <div role="status" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-8 text-center">
          <Loader2 className="size-5 motion-safe:animate-spin" style={{ color: t.muted }} aria-hidden />
          <p className="font-display text-[26px] leading-tight sm:text-[34px]">{title}</p>
          {author ? <p className="font-display text-[15px] italic" style={{ color: t.muted }}>{author}</p> : null}
          <span className="sr-only">Opening the book</span>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-8 text-center">
          <p className="font-display text-[24px] leading-tight">This book didn&rsquo;t open</p>
          <p className="max-w-sm text-[14px]" style={{ color: t.muted }}>
            {error}
          </p>
          {fileUrl ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setBytes(null);
                setReady(false);
                setAttempt((n) => n + 1);
              }}
              className="mt-1 inline-flex h-11 items-center rounded-full border px-5 text-[15px] font-medium hover:bg-current/5"
              style={{ borderColor: t.line }}
            >
              Try again
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Page turns: the outer quarters of the screen. Real buttons, so a keyboard or a screen reader can turn too. */}
      {ready && !error ? (
        <>
          <Edge dir={-1} onTurn={turn} />
          <Edge dir={1} onTurn={turn} />
        </>
      ) : null}

      {/* The running head and foot, always there and always quiet. */}
      <p aria-hidden className="pointer-events-none absolute inset-x-16 top-[calc(0.9rem+env(safe-area-inset-top))] truncate text-center font-display text-[13px] italic" style={{ color: t.muted }}>
        {state.label && format === "epub" ? state.label : title}
      </p>
      <p className="pointer-events-none absolute inset-x-6 bottom-[calc(0.7rem+env(safe-area-inset-bottom))] flex justify-between gap-4 text-[12px] tabular-nums" style={{ color: t.muted }}>
        <span className="truncate">{format === "epub" ? "" : state.label}</span>
        <span>{ready ? pct(state.progress) : ""}</span>
      </p>

      {/* Top bar */}
      <header className={cn(barBase, "top-0 border-b pt-[env(safe-area-inset-top)] backdrop-blur", shown ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0 focus-within:pointer-events-auto")} style={barSurface}>
        <div className="mx-auto flex h-12 max-w-[1180px] items-center gap-1 px-1.5">
          <BackLink variant="icon" home="/books" homeLabel="your shelf" onBeforeLeave={flush} className="text-current hover:bg-current/10" />
          <div className="min-w-0 flex-1 px-1">
            <h1 className="truncate font-display text-[16px] leading-tight">{title}</h1>
            {author ? <p className="truncate text-[12px]" style={{ color: t.muted }}>{author}</p> : null}
          </div>
          {toc.length ? (
            <button type="button" aria-label="Contents" aria-expanded={panel === "contents"} onClick={() => setPanel((p) => (p === "contents" ? "none" : "contents"))} className={iconBtn}>
              <List className="size-5" aria-hidden />
            </button>
          ) : null}
          <button type="button" aria-label="Page and text" aria-expanded={panel === "display"} onClick={() => setPanel((p) => (p === "display" ? "none" : "display"))} className={iconBtn}>
            <Type className="size-5" aria-hidden />
          </button>
        </div>
      </header>

      {/* Bottom bar: where you are, and a way to move through the whole book. */}
      <footer className={cn(barBase, "bottom-0 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur", shown && ready ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0 focus-within:pointer-events-auto")} style={barSurface}>
        <div className="mx-auto flex h-12 max-w-[760px] items-center gap-3 px-4">
          <span className="min-w-0 flex-1 truncate text-[12.5px]" style={{ color: t.muted }}>
            {state.label || title}
          </span>
          <input
            type="range"
            min={0}
            max={1000}
            step={1}
            value={Math.round(state.progress * 1000)}
            aria-label="Place in the book"
            aria-valuetext={`${pct(state.progress)} read`}
            onChange={(e) => handle.current?.goTo(Number(e.target.value) / 1000)}
            className="h-11 w-[46%] min-w-[120px] cursor-pointer"
            style={{ accentColor: t.link }}
          />
          <span className="w-10 text-right text-[12.5px] tabular-nums">{pct(state.progress)}</span>
        </div>
      </footer>

      {panel === "display" ? (
        <section aria-label="Page and text" className="absolute right-2 top-[calc(3.25rem+env(safe-area-inset-top))] z-30 w-[min(20rem,calc(100vw-1rem))] rounded-2xl border p-3 shadow-[0_18px_44px_-16px_rgb(0_0_0/0.45)]" style={{ background: t.dark ? "#211f2d" : "#ffffff", borderColor: t.line, color: t.ink }}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: t.muted }}>Paper</p>
          <div role="radiogroup" aria-label="Paper" className="mt-1.5 grid grid-cols-4 gap-2">
            {(Object.keys(READER_THEMES) as ReaderTheme[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={prefs.theme === k} onClick={() => change({ theme: k })} className="flex min-h-11 flex-col items-center gap-1 rounded-xl py-1 text-[11.5px]">
                <span className={cn("flex size-9 items-center justify-center rounded-full border font-display text-[15px]", prefs.theme === k && "ring-2 ring-offset-2")} style={{ background: READER_THEMES[k].bg, color: READER_THEMES[k].ink, borderColor: "rgb(128 128 128 / 0.35)", ["--tw-ring-color" as string]: t.link, ["--tw-ring-offset-color" as string]: t.dark ? "#211f2d" : "#ffffff" }}>
                  Aa
                </span>
                <span className={cn(prefs.theme === k && "font-semibold")}>{READER_THEMES[k].label}</span>
              </button>
            ))}
          </div>
          {format !== "pdf" ? (
            <>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: t.muted }}>Text size</p>
              <div className="mt-1 flex items-center gap-2">
                <button type="button" aria-label="Smaller text" disabled={prefs.size <= SIZE_MIN} onClick={() => change({ size: prefs.size - SIZE_STEP })} className={cn(iconBtn, "border disabled:opacity-40")} style={{ borderColor: t.line }}>
                  <Minus className="size-4" aria-hidden />
                </button>
                <span className="flex-1 text-center text-[14px] tabular-nums" aria-live="polite">{prefs.size}%</span>
                <button type="button" aria-label="Larger text" disabled={prefs.size >= SIZE_MAX} onClick={() => change({ size: prefs.size + SIZE_STEP })} className={cn(iconBtn, "border disabled:opacity-40")} style={{ borderColor: t.line }}>
                  <Plus className="size-4" aria-hidden />
                </button>
              </div>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: t.muted }}>Typeface</p>
              <div role="radiogroup" aria-label="Typeface" className="mt-1.5 flex gap-1.5">
                {(Object.keys(READER_FONTS) as ReaderFont[])
                  .filter((k) => format === "epub" || k !== "book")
                  .map((k) => {
                    const on = prefs.font === k || (format !== "epub" && prefs.font === "book" && k === "serif");
                    return (
                      <button key={k} type="button" role="radio" aria-checked={on} onClick={() => change({ font: k })} className={cn("relative h-9 flex-1 rounded-full border px-2 text-[13px] before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']", on && "font-semibold")} style={{ borderColor: on ? t.link : t.line, fontFamily: READER_FONTS[k].stack ?? undefined, color: on ? t.link : undefined }}>
                        {READER_FONTS[k].label}
                      </button>
                    );
                  })}
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {panel === "contents" ? (
        <nav aria-label="Contents" className="absolute inset-y-0 right-0 z-30 flex w-[min(22rem,88vw)] flex-col border-l pt-[env(safe-area-inset-top)] shadow-[-18px_0_44px_-20px_rgb(0_0_0/0.45)]" style={{ background: t.dark ? "#1b1926" : "#fffdf9", borderColor: t.line, color: t.ink }}>
          <div className="flex h-12 shrink-0 items-center justify-between pl-4 pr-1.5">
            <h2 className="font-display text-[18px]">Contents</h2>
            <button type="button" aria-label="Close contents" onClick={() => setPanel("none")} className={iconBtn}>
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <ol className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {toc.map((item, i) => {
              const here = item.label === state.label;
              return (
                <li key={`${item.href}-${i}`}>
                  <button
                    type="button"
                    aria-current={here ? "true" : undefined}
                    onClick={() => {
                      handle.current?.goToHref?.(item.href);
                      setPanel("none");
                      setBars(false);
                    }}
                    className={cn("flex min-h-11 w-full items-center rounded-xl py-1.5 pr-3 text-left text-[14px] leading-snug hover:bg-current/5", here && "font-semibold")}
                    style={{ paddingLeft: `${0.75 + Math.min(item.depth, 3) * 0.9}rem`, color: here ? t.link : undefined }}
                  >
                    {item.label}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      ) : null}
    </div>
  );
}

/** A page-turn zone: an outer quarter of the screen. A tap, a click or a sideways swipe that starts on it turns the page. */
function Edge({ dir, onTurn }: { dir: 1 | -1; onTurn: (dir: 1 | -1) => void }) {
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const Icon = dir > 0 ? ChevronRight : ChevronLeft;
  return (
    <button
      type="button"
      aria-label={dir > 0 ? "Next page" : "Previous page"}
      onClick={() => onTurn(dir)}
      onTouchStart={(e) => {
        const p = e.changedTouches[0];
        swipe.current = p ? { x: p.clientX, y: p.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const p = e.changedTouches[0];
        const s = swipe.current;
        swipe.current = null;
        if (!p || !s) return;
        const dx = p.clientX - s.x;
        if (Math.abs(dx) > 50 && Math.abs(p.clientY - s.y) < 60) {
          // The swipe decides the direction; the click that would follow is not a second turn.
          e.preventDefault();
          onTurn(dx < 0 ? 1 : -1);
        }
      }}
      className={cn("group absolute bottom-[calc(2.5rem+env(safe-area-inset-bottom))] top-[calc(3rem+env(safe-area-inset-top))] z-10 flex w-[22%] max-w-[180px] items-center focus-visible:outline-none", dir > 0 ? "right-0 justify-end pr-1" : "left-0 justify-start pl-1")}
    >
      <Icon className="size-7 opacity-0 motion-safe:transition-opacity group-hover:opacity-40 group-focus-visible:opacity-70" aria-hidden />
    </button>
  );
}
