"use client";
import type { Book as EpubBook, Rendition } from "epubjs";
import { useEffect, useRef } from "react";
import { READER_FONTS, READER_THEMES, clamp01, type ReaderPrefs, type TocItem, type ViewProps } from "./reader-types";

/**
 * An EPUB, paginated like a Kindle page (docs/books.md › Reader). The book's own pages are untrusted: they render in
 * sandboxed frames where scripts never run, and only this component talks to them. The engine is loaded only here.
 */
type Loc = { start: { index: number; href: string; cfi: string; displayed: { page: number; total: number } }; atEnd: boolean };
type NavItem = { label: string; href: string; subitems?: NavItem[] };

const flatten = (items: NavItem[], depth = 0): TocItem[] => items.flatMap((i) => [{ label: (i.label ?? "").trim() || "Untitled", href: i.href, depth }, ...flatten(i.subitems ?? [], depth + 1)]);
const bare = (href: string) => (href.split("#")[0] ?? "").replace(/^\.?\//, "");

function applyPrefs(r: Rendition, prefs: ReaderPrefs) {
  const t = READER_THEMES[prefs.theme];
  r.themes.default({
    "html, body": { background: "transparent !important", color: `${t.ink} !important` },
    // A comfortable default the book's own styles can still override.
    body: { "line-height": "1.6" },
    // Night and sepia only work if the book's own ink gives way to the page's.
    "p, div, span, li, td, th, blockquote, h1, h2, h3, h4, h5, h6, em, strong, i, b, cite, dd, dt, figcaption": { color: "inherit !important", "background-color": "transparent !important" },
    "a, a:link, a:visited": { color: `${t.link} !important` },
    "img, svg": { "max-width": "100% !important", "max-height": "100% !important" },
    "::selection": { background: "rgb(109 91 245 / 0.25)" },
  });
  r.themes.fontSize(`${prefs.size}%`);
  const stack = READER_FONTS[prefs.font].stack;
  // An empty override hands the choice back to the book.
  r.themes.override("font-family", stack ?? "", !!stack);
}

export default function EpubView({ bytes, start, prefs, register, onState, onToc, onTap, onWord, onDrag, onPinch, onReady, onError }: ViewProps) {
  const el = useRef<HTMLDivElement>(null);
  const rendition = useRef<Rendition | null>(null);
  const latest = useRef({ prefs, onState, onToc, onTap, onWord, onDrag, onPinch, onReady, onError });
  useEffect(() => {
    latest.current = { prefs, onState, onToc, onTap, onWord, onDrag, onPinch, onReady, onError };
  });

  useEffect(() => {
    let dead = false;
    let book: EpubBook | null = null;
    void (async () => {
      try {
        const { default: ePub } = await import("epubjs");
        if (dead || !el.current) return;
        // The engine keeps the buffer: give it its own copy.
        // Its stylesheets, fonts and pictures are handed to the frames as blob: URLs (allowed for those in the CSP).
        book = ePub(bytes.slice().buffer as ArrayBuffer, { replacements: "blobUrl" });
        // Scripts would never run in the sandbox; taking them out of each chapter keeps the console quiet too.
        (book.spine as unknown as { hooks: { content: { register(fn: (doc: Document) => void): void } } }).hooks.content.register((doc) => {
          doc.querySelectorAll("script").forEach((s) => s.remove());
          // Pinching sets the text size here, so the browser's own zoom stays out of the book's pages.
          doc.documentElement.style.touchAction = "pan-y";
        });
        // Scroll: the chapters stack in one column that scrolls down (the shell opens a new view when this changes).
        const scrolled = latest.current.prefs.flow === "scroll";
        const r = book.renderTo(el.current, scrolled ? { width: "100%", height: "100%", flow: "scrolled", manager: "continuous", spread: "none", allowScriptedContent: false } : { width: "100%", height: "100%", flow: "paginated", spread: "auto", minSpreadWidth: 1000, allowScriptedContent: false });
        rendition.current = r;
        applyPrefs(r, latest.current.prefs);

        let toc: TocItem[] = [];
        let located = false;
        let last: Loc | null = null;
        const spineLength = () => Math.max(1, ((book!.spine as unknown as { spineItems?: unknown[] }).spineItems ?? []).length);
        const report = (loc: Loc) => {
          last = loc;
          const rough = (loc.start.index + (loc.start.displayed.page - 1) / Math.max(1, loc.start.displayed.total)) / spineLength();
          const exact = located ? book!.locations.percentageFromCfi(loc.start.cfi) : NaN;
          const here = bare(loc.start.href);
          const chapter = [...toc].reverse().find((t) => bare(t.href) === here)?.label ?? "";
          latest.current.onState({ progress: loc.atEnd ? 1 : clamp01(Number.isFinite(exact) && exact > 0 ? exact : rough), position: loc.start.cfi, label: chapter });
        };
        r.on("relocated", (loc: Loc) => report(loc));

        // A tap in the page (the frames swallow clicks, the engine passes them on). Links and selections are left alone.
        r.on("click", (e: MouseEvent) => {
          const target = e.target as Element | null;
          if (target?.closest?.("a")) return;
          if ((e.view?.getSelection?.()?.toString() ?? "").length) return;
          latest.current.onTap();
        });
        r.on("keyup", (e: KeyboardEvent) => {
          if (e.key === "ArrowRight" || e.key === "PageDown") void r.next();
          if (e.key === "ArrowLeft" || e.key === "PageUp") void r.prev();
          if (e.key === "Escape") latest.current.onTap();
        });
        // Pressing and holding a word (or double-clicking it) selects it: the shell looks it up.
        r.on("selected", (_cfi: string, contents: { window?: Window } | undefined) => {
          const text = contents?.window?.getSelection?.()?.toString() ?? "";
          if (text) latest.current.onWord?.(text);
        });
        // A swipe in the page: the shell moves the page with the finger and decides whether it turns.
        // Two fingers: a pinch for the text size, never a swipe.
        let touch: { x: number; y: number; t: number } | null = null;
        let pinch: number | null = null;
        const spread = (e: TouchEvent) => Math.hypot(e.touches[0]!.screenX - e.touches[1]!.screenX, e.touches[0]!.screenY - e.touches[1]!.screenY);
        r.on("touchstart", (e: TouchEvent) => {
          if (e.touches.length === 2) {
            if (touch) latest.current.onDrag?.("cancel", 0, 0, 0);
            touch = null;
            pinch = Math.max(1, spread(e));
            latest.current.onPinch?.("start", 1);
            return;
          }
          const t = e.touches.length === 1 && pinch === null ? e.touches[0] : undefined;
          touch = t ? { x: t.screenX, y: t.screenY, t: e.timeStamp } : null;
          if (touch) latest.current.onDrag?.("start", 0, 0, 0);
        });
        r.on("touchmove", (e: TouchEvent) => {
          if (pinch !== null) return void (e.touches.length >= 2 && latest.current.onPinch?.("move", spread(e) / pinch));
          const t = e.touches[0];
          if (touch && t) latest.current.onDrag?.("move", t.screenX - touch.x, t.screenY - touch.y, e.timeStamp - touch.t);
        });
        r.on("touchend", (e: TouchEvent) => {
          if (pinch !== null) {
            if (e.touches.length < 2) {
              pinch = null;
              latest.current.onPinch?.("end", 1);
            }
            return;
          }
          const t = e.changedTouches[0];
          if (!touch || !t) return;
          latest.current.onDrag?.("end", t.screenX - touch.x, t.screenY - touch.y, e.timeStamp - touch.t);
          touch = null;
        });

        register({
          prev: () => void r.prev(),
          next: () => void r.next(),
          goTo: (f) => {
            if (located) void r.display(book!.locations.cfiFromPercentage(clamp01(f)));
            else void r.display(Math.min(spineLength() - 1, Math.floor(clamp01(f) * spineLength())));
          },
          goToHref: (href) => void r.display(href),
        });

        // Open where they left off; a position from an older copy of the book falls back to the start.
        await r.display(start || undefined).catch(() => r.display());
        if (dead) return;
        latest.current.onReady();
        void book.loaded.navigation.then((nav) => {
          if (dead) return;
          toc = flatten((nav.toc ?? []) as NavItem[]);
          latest.current.onToc(toc);
          if (last) report(last);
        });
        // Exact percentages need the whole book measured once; until then the chapter count gives a fair estimate.
        void book.ready
          .then(() => book!.locations.generate(1600))
          .then(() => {
            if (dead) return;
            located = true;
            if (last) report(last);
          })
          .catch(() => undefined);
      } catch {
        if (!dead) latest.current.onError("We couldn't open this book. The file may be damaged or copy-protected.");
      }
    })();
    return () => {
      dead = true;
      register(null);
      rendition.current = null;
      try {
        book?.destroy();
      } catch {
        /* already gone */
      }
    };
  }, [bytes, start, register]);

  useEffect(() => {
    if (rendition.current) applyPrefs(rendition.current, prefs);
  }, [prefs]);

  return <div ref={el} className="size-full" />;
}
