"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { docxBlocks, sectionsOf, textBlocks, type FlowBlock } from "@/lib/books/flow";
import { READER_FONTS, clamp01, type TocItem, type ViewProps } from "./reader-types";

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
export default function FlowView({ bytes, format, ready, startProgress, prefs, register, onState, onToc, onTap, onReady, onError }: ViewProps & { format: "txt" | "docx" | "pdf"; ready?: FlowBlock[] }) {
  const frame = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [blocks, setBlocks] = useState<FlowBlock[] | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // The section on screen; `seq` changes on every jump, so a jump within the same section is laid out again.
  const [at, setAt] = useState({ sec: 0, seq: 0 });
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  // Which layout `pages` was counted for: the page count waits for the count of the layout on screen.
  const [measured, setMeasured] = useState("");
  // Where to land in the section once it is laid out, as a fraction of it (1: its last page).
  const frac = useRef(0);
  const latest = useRef({ onState, onReady, onError, onToc });
  useEffect(() => {
    latest.current = { onState, onReady, onError, onToc };
  });

  const sections = useMemo(() => (blocks ? sectionsOf(blocks) : []), [blocks]);
  const total = sections.length ? sections[sections.length - 1]!.off + sections[sections.length - 1]!.len : 1;
  const locate = (fraction: number) => {
    const target = clamp01(fraction) * total;
    let lo = 0;
    let hi = sections.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (sections[mid]!.off <= target) lo = mid;
      else hi = mid - 1;
    }
    const s = sections[lo];
    return { sec: lo, frac: s && s.len ? Math.min(1, Math.max(0, (target - s.off) / s.len)) : 0 };
  };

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

  // Open where the creator left off, and offer the chapters as contents.
  const opened = useRef(false);
  useEffect(() => {
    if (!blocks || !sections.length || opened.current) return;
    opened.current = true;
    const { sec, frac: f } = locate(startProgress);
    frac.current = f;
    setAt((a) => ({ sec, seq: a.seq + 1 }));
    const level = blocks.some((b) => b.kind === "h1") ? "h1" : "h2";
    const toc: TocItem[] = [];
    let s = 0;
    blocks.forEach((b, i) => {
      while (s < sections.length - 1 && sections[s]!.end <= i) s++;
      if (b.kind === level && toc.length < 500) toc.push({ label: b.text.slice(0, 120), href: `#s${s}`, depth: 0 });
    });
    if (toc.length >= 2) latest.current.onToc(toc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks, sections]);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const spread = box.w >= 1000;
  const step = box.w + GAP;

  // Count the section's pages once its words are laid out, and land at the right place in it. A layout effect, so the
  // new page and its count are on screen together, never a frame of the old page in between.
  useLayoutEffect(() => {
    if (!blocks || !inner.current || !box.w) return;
    const n = Math.max(1, Math.ceil((inner.current.scrollWidth + GAP) / step));
    setPages(n);
    setMeasured(`${at.sec}:${at.seq}:${box.w}x${box.h}:${prefs.size}:${prefs.font}`);
    setPage(Math.min(n - 1, Math.floor(frac.current * n + 1e-6)));
  }, [blocks, at, box.w, box.h, step, prefs.size, prefs.font]);

  const sec = sections[at.sec];
  // Pages are counted at the size of the first chapter laid out at this text size and screen: a near count for the
  // whole book, as a Kindle gives, that stays the same from chapter to chapter and only ever goes up as you read.
  const perPage = useRef({ key: "", chars: 0 });
  useLayoutEffect(() => {
    if (!sec || measured !== `${at.sec}:${at.seq}:${box.w}x${box.h}:${prefs.size}:${prefs.font}`) return;
    const read = sec.off + (page / pages) * sec.len;
    const progress = Math.min(1, read / total);
    const key = `${box.w}x${box.h}:${prefs.size}:${prefs.font}`;
    if (perPage.current.key !== key || (!perPage.current.chars && pages >= 3)) perPage.current = { key, chars: pages >= 3 || sections.length === 1 ? sec.len / pages : 0 };
    const per = perPage.current.chars || sec.len / pages || 1;
    const now = Math.floor(read / per) + 1;
    const all = Math.max(now, Math.ceil(total / per));
    latest.current.onState({ progress: page === pages - 1 && sec === sections[sections.length - 1] ? 1 : progress, position: progress.toFixed(6), label: `Page ${now} of ${all}` });
  }, [sec, page, pages, total, sections, box.w, box.h, prefs.size, prefs.font, measured, at.sec, at.seq]);

  const cur = useRef({ sec: 0, page: 0, pages: 1, step: 1 });
  useEffect(() => {
    cur.current = { sec: at.sec, page, pages, step };
  }, [at.sec, page, pages, step]);
  useEffect(() => {
    if (!sections.length) return;
    const jump = (s: number, f: number) => {
      frac.current = f;
      setAt((a) => ({ sec: s, seq: a.seq + 1 }));
    };
    // The pages of a section sit side by side, so a turn is a slide: the next page is already there, beside this one.
    const slide = (el: HTMLElement) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      el.style.transition = "transform 240ms cubic-bezier(0.2, 0.7, 0.2, 1)";
      const end = () => {
        el.style.transition = "";
        el.removeEventListener("transitionend", end);
      };
      el.addEventListener("transitionend", end);
      window.setTimeout(end, 400);
    };
    const turn = (d: 1 | -1 | 0) => {
      const c = cur.current;
      const el = inner.current;
      const to = c.page + d;
      if (d !== 0 && to >= 0 && to < c.pages) {
        if (el) {
          slide(el);
          el.style.transform = `translateX(${-to * c.step}px)`;
        }
        frac.current = to / c.pages;
        setPage(to);
        return;
      }
      if (el) el.style.transform = `translateX(${-c.page * c.step}px)`;
      // The next chapter is laid out when it is reached.
      if (d > 0 && c.sec < sections.length - 1) jump(c.sec + 1, 0);
      else if (d < 0 && c.sec > 0) jump(c.sec - 1, 1);
      else if (el) slide(el);
    };
    register({
      prev: () => turn(-1),
      next: () => turn(1),
      drag: (dx) => {
        const c = cur.current;
        const el = inner.current;
        if (!el) return;
        // At either end of the book the page only gives a little.
        const end = (dx > 0 && c.page === 0 && c.sec === 0) || (dx < 0 && c.page === c.pages - 1 && c.sec === sections.length - 1);
        el.style.transition = "";
        el.style.transform = `translateX(${-c.page * c.step + (end ? dx * 0.25 : dx)}px)`;
      },
      settle: (d) => turn(d),
      goTo: (f) => {
        const l = locate(f);
        jump(l.sec, l.frac);
      },
      goToHref: (href) => {
        const s = Number(/^#s(\d+)$/.exec(href)?.[1]);
        if (Number.isInteger(s) && s >= 0 && s < sections.length) jump(s, 0);
      },
    });
    return () => register(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [register, sections]);

  const stack = READER_FONTS[prefs.font].stack ?? READER_FONTS.serif.stack;
  const shown = blocks && sec ? blocks.slice(sec.start, sec.end) : [];
  return (
    // `overflow: clip` (and the reset) so nothing, such as a selection dragged past the edge, can scroll the pages sideways.
    <div ref={frame} className="size-full overflow-clip" onScroll={(e) => (e.currentTarget.scrollLeft = 0)} onClick={() => !window.getSelection()?.toString() && onTap()}>
      <div
        ref={inner}
        key={at.sec}
        className="h-full will-change-transform"
        // The width is set in whole pixels and the columns are counted, not sized: each page is then exactly `step` wide,
        // so turning to page 300 lands as exactly on the margin as page 1 (a measured width can be a fraction of a pixel).
        style={{ width: box.w || undefined, columnCount: spread ? 2 : 1, columnGap: GAP, columnFill: "auto", transform: `translateX(${-page * step}px)`, fontFamily: stack, fontSize: `${(18 * prefs.size) / 100}px`, lineHeight: 1.65 }}
      >
        {shown.map((b, i) =>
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
