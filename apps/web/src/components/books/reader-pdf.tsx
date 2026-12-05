"use client";
import { useEffect, useRef, useState } from "react";
import { openPdf, renderPdfPage, type PdfDoc } from "@/lib/books/pdf";
import { READER_THEMES, clamp01, type ViewProps } from "./reader-types";

/**
 * A PDF, one page at a time (docs/books.md › Reader). On a wide screen the whole page fits; on a phone it fills the
 * width and scrolls, so the words stay large enough to read. Night and sepia tint the page rather than redraw it.
 */
export default function PdfView({ bytes, start, startProgress, prefs, register, onState, onTap, onReady, onError }: ViewProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [page, setPage] = useState(1);
  const [box, setBox] = useState({ w: 0, h: 0 });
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

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!doc || !canvas.current || !box.w || !box.h) return;
    let dead = false;
    const el = canvas.current;
    void (async () => {
      try {
        const p = await doc.getPage(page);
        const v = p.getViewport({ scale: 1 });
        // Phones: fill the width and scroll. Wider: the whole page in view.
        const width = box.w < 640 ? box.w : Math.min(box.w, Math.floor((box.h * v.width) / v.height));
        // Draw off-screen first so a quick second turn never shows half a page.
        const scratch = document.createElement("canvas");
        await renderPdfPage(doc, page, scratch, width);
        if (dead) return;
        el.width = scratch.width;
        el.height = scratch.height;
        el.style.width = scratch.style.width;
        el.style.height = scratch.style.height;
        el.getContext("2d")?.drawImage(scratch, 0, 0);
        frame.current?.scrollTo({ top: 0 });
      } catch {
        if (!dead) latest.current.onError("We couldn't show this page.");
      }
    })();
    return () => {
      dead = true;
    };
  }, [doc, page, box.w, box.h]);

  useEffect(() => {
    if (!doc) return;
    latest.current.onState({ progress: doc.numPages > 1 ? (page - 1) / (doc.numPages - 1) : 1, position: `page:${page}`, label: `Page ${page} of ${doc.numPages}` });
  }, [doc, page]);

  useEffect(() => {
    if (!doc) return;
    const to = (n: number) => Math.min(doc.numPages, Math.max(1, n));
    register({ prev: () => setPage((p) => to(p - 1)), next: () => setPage((p) => to(p + 1)), goTo: (f) => setPage(to(Math.round(clamp01(f) * (doc.numPages - 1)) + 1)) });
    return () => register(null);
  }, [doc, register]);

  const t = READER_THEMES[prefs.theme];
  return (
    <div ref={frame} className="flex size-full justify-center overflow-y-auto overflow-x-hidden" onClick={onTap}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={doc ? `Page ${page} of ${doc.numPages}` : "Page"}
        className="my-auto block shrink-0 rounded-[2px] shadow-[0_2px_6px_rgb(0_0_0/0.12),0_18px_40px_-18px_rgb(0_0_0/0.35)]"
        style={{ filter: t.dark ? "invert(0.9) hue-rotate(180deg)" : prefs.theme === "sepia" ? "sepia(0.35)" : undefined }}
      />
    </div>
  );
}
