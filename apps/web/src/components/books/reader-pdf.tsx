"use client";
import { useEffect, useRef, useState } from "react";
import { fitWidth, trimFor, typicalBox, type Box } from "@/lib/books/page-trim";
import { openPdf, pageInk, pdfTextLayer, renderPdfPage, type PdfDoc } from "@/lib/books/pdf";
import { READER_THEMES, clamp01, type ViewProps } from "./reader-types";

/**
 * A PDF, one page at a time (docs/books.md › Reader). The page's empty margins are trimmed to the book's text block and
 * what is left is fitted to the screen at one scale, so the words fill a phone without being stretched; the paper
 * itself melts into the reader's own. A very tall block on a phone fills the width and scrolls rather than shrink.
 * Night and sepia tint the page rather than redraw it.
 */
export default function PdfView({ bytes, start, startProgress, prefs, register, onState, onTap, onReady, onError }: ViewProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [page, setPage] = useState(1);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // The book's typical text block, from a few sample pages; and each page's own ink, measured once.
  const [typical, setTypical] = useState<Box | null | undefined>(undefined);
  const inks = useRef(new Map<number, Promise<{ full: Box; body: Box } | null>>());
  const latest = useRef({ onState, onReady, onError });
  useEffect(() => {
    latest.current = { onState, onReady, onError };
  });

  useEffect(() => {
    let dead = false;
    let opened: PdfDoc | null = null;
    // pdf.js takes the buffer it is given: hand it a copy.
    openPdf(bytes.slice())
      .then((d) => {
        opened = d;
        if (dead) return void d.destroy();
        const saved = /^page:(\d+)$/.exec(start ?? "")?.[1];
        const first = saved ? Number(saved) : Math.round(clamp01(startProgress) * (d.numPages - 1)) + 1;
        setPage(Math.min(d.numPages, Math.max(1, first)));
        setDoc(d);
        latest.current.onReady();
      })
      .catch(() => !dead && latest.current.onError("We couldn't open this PDF. It may be damaged or password-protected."));
    return () => {
      dead = true;
      void opened?.destroy();
    };
  }, [bytes, start, startProgress]);

  const inkOf = (d: PdfDoc, n: number) => {
    let m = inks.current.get(n);
    if (!m) {
      m = pageInk(d, n).catch(() => null);
      inks.current.set(n, m);
    }
    return m;
  };

  useEffect(() => {
    if (!doc) return;
    let dead = false;
    inks.current = new Map();
    // Up to seven pages spread through the book, past the cover and before the back matter.
    const n = doc.numPages;
    const picks = n <= 2 ? [1] : [...new Set(Array.from({ length: Math.min(7, n - 2) }, (_, i) => 2 + Math.round((i * (n - 3)) / Math.max(1, Math.min(7, n - 2) - 1))))];
    void (async () => {
      const boxes: (Box | null)[] = [];
      for (const p of picks) boxes.push((await inkOf(doc, p))?.body ?? null);
      if (!dead) setTypical(typicalBox(boxes));
    })();
    return () => {
      dead = true;
    };
  }, [doc]);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    // Wait for the book's text block, so the first page is drawn once, at the size the rest will have.
    if (!doc || !canvas.current || !box.w || !box.h || typical === undefined) return;
    let dead = false;
    const el = canvas.current;
    void (async () => {
      try {
        const p = await doc.getPage(page);
        const v = p.getViewport({ scale: 1 });
        // Only the part of the page with words on it, as large as fits, one scale both ways.
        const trim = trimFor(typical ?? null, (await inkOf(doc, page))?.body ?? null);
        const tw = trim.x1 - trim.x0;
        const th = trim.y1 - trim.y0;
        const width = fitWidth(v.width * tw, v.height * th, box.w, box.h);
        if (!width) return;
        // Draw off-screen first so a quick second turn never shows half a page.
        const scratch = document.createElement("canvas");
        await renderPdfPage(doc, page, scratch, width / tw);
        if (dead) return;
        const sx = Math.floor(trim.x0 * scratch.width);
        const sy = Math.floor(trim.y0 * scratch.height);
        const sw = Math.max(1, Math.round(tw * scratch.width));
        const sh = Math.max(1, Math.round(th * scratch.height));
        el.width = sw;
        el.height = sh;
        el.style.width = `${width}px`;
        el.style.height = `${(width * sh) / sw}px`;
        el.getContext("2d")?.drawImage(scratch, sx, sy, sw, sh, 0, 0, sw, sh);
        const scale = width / tw / v.width;
        // The page is on screen: now it counts as turned (the shell animates the turn from here).
        latest.current.onState({ progress: doc.numPages > 1 ? (page - 1) / (doc.numPages - 1) : 1, position: `page:${page}`, label: `Page ${page} of ${doc.numPages}` });
        if (words.current) {
          words.current.style.width = el.style.width;
          words.current.style.height = el.style.height;
          await pdfTextLayer(doc, page, words.current, scale, trim.x0 * v.width * scale, trim.y0 * v.height * scale).catch(() => words.current?.replaceChildren());
        }
        frame.current?.scrollTo({ top: 0 });
      } catch {
        if (!dead) latest.current.onError("We couldn't show this page.");
      }
    })();
    return () => {
      dead = true;
    };
  }, [doc, page, box.w, box.h, typical]);

  useEffect(() => {
    if (!doc) return;
    const to = (n: number) => Math.min(doc.numPages, Math.max(1, n));
    register({ prev: () => setPage((p) => to(p - 1)), next: () => setPage((p) => to(p + 1)), goTo: (f) => setPage(to(Math.round(clamp01(f) * (doc.numPages - 1)) + 1)) });
    return () => register(null);
  }, [doc, register]);

  const t = READER_THEMES[prefs.theme];
  return (
    <div ref={frame} className="flex size-full justify-center overflow-y-auto overflow-x-clip" onScroll={(e) => (e.currentTarget.scrollLeft = 0)} onClick={onTap}>
      <div className="relative my-auto shrink-0">
        <canvas
          ref={canvas}
          role="img"
          aria-label={doc ? `Page ${page} of ${doc.numPages}` : "Page"}
          className="block"
          // The page's paper becomes the reader's: white multiplies into a light paper; at night the inverted page lightens onto it.
          style={{ filter: t.dark ? "invert(1) hue-rotate(180deg) brightness(0.86)" : prefs.theme === "sepia" ? "sepia(0.35)" : undefined, mixBlendMode: t.dark ? "lighten" : "multiply" }}
        />
        {/* The page's words, invisible but selectable: press and hold one to look it up. */}
        <div ref={words} className="absolute left-0 top-0 overflow-hidden leading-none text-transparent [&>span]:absolute [&>span]:origin-top-left [&>span]:cursor-text [&>span]:whitespace-pre [&>span]:font-sans [&_span::selection]:bg-[rgb(91_71_224/0.28)]" />
      </div>
    </div>
  );
}
