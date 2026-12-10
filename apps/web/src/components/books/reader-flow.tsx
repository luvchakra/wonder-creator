"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { docxBlocks, textBlocks, type FlowBlock } from "@/lib/books/flow";
import { READER_FONTS, clamp01, type ViewProps } from "./reader-types";

/**
 * A text file, a Word document or a PDF's reflowed words, set as pages (docs/books.md › Reader): the words flow through columns the width of
 * the page, and a page turn slides one column on. Only plain text is rendered — never the file's own markup.
 */
const GAP = 48;

async function blocksOf(bytes: Uint8Array, format: "txt" | "docx"): Promise<FlowBlock[]> {
  if (format === "txt") return textBlocks(new TextDecoder("utf-8").decode(bytes));
  const { unzipSync } = await import("fflate");
  const part = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" && f.originalSize < 64 * 1024 * 1024 })["word/document.xml"];
  if (!part) throw new Error("no document");
  const doc = new DOMParser().parseFromString(new TextDecoder("utf-8").decode(part), "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("bad document");
  return docxBlocks(doc);
}

/** `ready`: blocks already made (a PDF reflowed by the shell, maybe from this device's cache); then `bytes` is unused. */
export default function FlowView({ bytes, format, ready, startProgress, prefs, register, onState, onTap, onReady, onError }: ViewProps & { format: "txt" | "docx" | "pdf"; ready?: FlowBlock[] }) {
  const frame = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [blocks, setBlocks] = useState<FlowBlock[] | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [total, setTotal] = useState(1);
  const [page, setPage] = useState(0);
  const fraction = useRef(clamp01(startProgress));
  const latest = useRef({ onState, onReady, onError });
  useEffect(() => {
    latest.current = { onState, onReady, onError };
  });

  useEffect(() => {
    let dead = false;
    (ready ? Promise.resolve(ready) : format === "pdf" ? Promise.reject(new Error("no blocks")) : blocksOf(bytes, format))
      .then((b) => {
        if (dead) return;
        if (!b.length) return latest.current.onError("This file has no words to read.");
        setBlocks(b);
        latest.current.onReady();
      })
      .catch(() => !dead && latest.current.onError("We couldn't open this file. It may be damaged."));
    return () => {
      dead = true;
    };
  }, [bytes, format, ready]);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const spread = box.w >= 1000;
  const step = box.w + GAP;

  // Count the pages once the words are laid out, and stay at the same place in the book when the layout changes.
  useLayoutEffect(() => {
    if (!blocks || !inner.current || !box.w) return;
    const pages = Math.max(1, Math.ceil((inner.current.scrollWidth + GAP) / step));
    setTotal(pages);
    setPage(Math.min(pages - 1, Math.round(fraction.current * (pages - 1))));
  }, [blocks, box.w, box.h, step, prefs.size, prefs.font]);

  useEffect(() => {
    if (!blocks) return;
    const progress = total > 1 ? page / (total - 1) : 1;
    latest.current.onState({ progress, position: progress.toFixed(4), label: `Page ${page + 1} of ${total}` });
  }, [blocks, page, total]);

  const at = useRef(0);
  useEffect(() => {
    at.current = page;
  }, [page]);
  useEffect(() => {
    const go = (n: number) => {
      const to = Math.min(total - 1, Math.max(0, n));
      fraction.current = total > 1 ? to / (total - 1) : 0;
      setPage(to);
    };
    register({ prev: () => go(at.current - 1), next: () => go(at.current + 1), goTo: (f) => go(Math.round(clamp01(f) * (total - 1))) });
    return () => register(null);
  }, [register, total]);

  const stack = READER_FONTS[prefs.font].stack ?? READER_FONTS.serif.stack;
  return (
    // `overflow: clip` (and the reset) so nothing, such as a selection dragged past the edge, can scroll the pages sideways.
    <div ref={frame} className="size-full overflow-clip" onScroll={(e) => (e.currentTarget.scrollLeft = 0)} onClick={() => !window.getSelection()?.toString() && onTap()}>
      <div
        ref={inner}
        className="h-full"
        // The width is set in whole pixels and the columns are counted, not sized: each page is then exactly `step` wide,
        // so turning to page 300 lands as exactly on the margin as page 1 (a measured width can be a fraction of a pixel).
        style={{ width: box.w || undefined, columnCount: spread ? 2 : 1, columnGap: GAP, columnFill: "auto", transform: `translateX(${-page * step}px)`, fontFamily: stack, fontSize: `${(18 * prefs.size) / 100}px`, lineHeight: 1.65 }}
      >
        {blocks?.map((b, i) =>
          b.kind === "p" ? (
            <p key={i} className="mb-[0.9em] hyphens-auto [overflow-wrap:anywhere]" style={{ orphans: 2, widows: 2 }}>
              {b.text}
            </p>
          ) : b.kind === "h1" ? (
            <h2 key={i} className="mb-[0.6em] mt-[0.4em] break-after-avoid text-[1.7em] font-semibold leading-tight [overflow-wrap:anywhere]">
              {b.text}
            </h2>
          ) : (
            <h3 key={i} className="mb-[0.5em] mt-[1em] break-after-avoid text-[1.25em] font-semibold leading-snug [overflow-wrap:anywhere]">
              {b.text}
            </h3>
          ),
        )}
      </div>
    </div>
  );
}
