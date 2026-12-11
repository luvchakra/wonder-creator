"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { docxBlocks, sectionsOf, textBlocks, type FlowBlock } from "@/lib/books/flow";
import { chunkEnd, pickVoice, wordStart } from "@/lib/books/read-aloud";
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
export default function FlowView({ bytes, format, ready, startProgress, prefs, register, onState, onToc, onTap, onReady, onError, onSpeech }: ViewProps & { format: "txt" | "docx" | "pdf"; ready?: FlowBlock[] }) {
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
  const latest = useRef({ onState, onReady, onError, onToc, onSpeech });
  useEffect(() => {
    latest.current = { onState, onReady, onError, onToc, onSpeech };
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

  // Reading aloud (see `read-aloud.ts`). `follow`: a place the voice has reached in a section not yet laid out;
  // `restart`: the reader turned the page, so the voice carries on from the new page.
  const voice = useRef({ on: false, playing: false, block: 0, offset: 0, spoken: 0, rate: 1, utter: null as SpeechSynthesisUtterance | null, follow: null as { block: number; at: number; from: number; to: number } | null, restart: false });
  const show = useRef<(block: number, at: number, from: number, to: number) => void>(() => undefined);
  const restartVoice = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    const f = voice.current.follow;
    if (!f || !sec || f.block < sec.start || f.block >= sec.end || measured !== `${at.sec}:${at.seq}:${box.w}x${box.h}:${prefs.size}:${prefs.font}`) return;
    voice.current.follow = null;
    show.current(f.block, f.at, f.from, f.to);
  }, [sec, measured, at.sec, at.seq, box.w, box.h, prefs.size, prefs.font]);
  useEffect(() => {
    if (!voice.current.restart) return;
    voice.current.restart = false;
    restartVoice.current();
  }, [page, at]);
  useEffect(
    () => () => {
      if (voice.current.on) window.speechSynthesis?.cancel();
      if (typeof CSS !== "undefined" && "highlights" in CSS) CSS.highlights.delete("book-reading");
    },
    [],
  );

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
    // Reading aloud. A turn the reader makes (not one the voice makes) moves the voice to the new page.
    const v = voice.current;
    const userTurn = () => {
      if (v.on) v.restart = true;
    };
    const report = (state: "off" | "playing" | "paused") => latest.current.onSpeech?.(state);
    const textNode = (block: number) => {
      const s = sections[cur.current.sec];
      if (!s || block < s.start || block >= s.end) return null;
      const n = inner.current?.children[block - s.start]?.firstChild;
      return n && n.nodeType === Node.TEXT_NODE ? (n as Text) : null;
    };
    const rangeOf = (node: Text, from: number, to: number) => {
      const r = document.createRange();
      r.setStart(node, Math.min(from, node.length));
      r.setEnd(node, Math.min(Math.max(from, to), node.length));
      return r;
    };
    // The page a place in this section is on, from where it is drawn in the strip of pages.
    const pageOf = (node: Text, offset: number) => {
      const el = inner.current;
      if (!el) return null;
      const r = rangeOf(node, offset, offset + 1);
      const rect = r.getClientRects()[0] ?? r.getBoundingClientRect();
      if (!rect || (!rect.width && !rect.height)) return null;
      return Math.max(0, Math.min(cur.current.pages - 1, Math.floor((rect.left - el.getBoundingClientRect().left + 1) / cur.current.step)));
    };
    const highlight = (node: Text, from: number, to: number) => {
      if (typeof CSS === "undefined" || !("highlights" in CSS) || typeof Highlight === "undefined") return;
      CSS.highlights.set("book-reading", new Highlight(rangeOf(node, from, to)));
    };
    // Keep the page on the word being spoken (`at`), and mark the sentence (`from`..`to`).
    show.current = (block, at, from, to) => {
      const s = sections[cur.current.sec];
      if (!s || block < s.start || block >= s.end) {
        const target = sections.findIndex((x) => block >= x.start && block < x.end);
        if (target < 0) return;
        const t = sections[target]!;
        let chars = 0;
        for (let i = t.start; i < block; i++) chars += blocks![i]!.text.length + 1;
        v.follow = { block, at, from, to };
        jump(target, Math.min(1, (chars + at) / Math.max(1, t.len)));
        return;
      }
      const node = textNode(block);
      if (!node) return;
      highlight(node, from, to);
      const p = pageOf(node, at);
      const c = cur.current;
      if (p === null || p === c.page) return;
      const el = inner.current;
      if (el && Math.abs(p - c.page) === 1) slide(el);
      if (el) el.style.transform = `translateX(${-p * c.step}px)`;
      frac.current = p / c.pages;
      setPage(p);
    };
    // The first words on the page: where the voice starts.
    const firstOnPage = () => {
      const s = sections[cur.current.sec];
      const el = inner.current;
      const fr = frame.current?.getBoundingClientRect();
      if (!s || !el || !fr) return { block: s?.start ?? 0, offset: 0 };
      const d = document as Document & { caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null; caretRangeFromPoint?(x: number, y: number): Range | null };
      for (let y = fr.top + 6; y < fr.top + Math.min(260, fr.height); y += 10) {
        const p = d.caretPositionFromPoint ? d.caretPositionFromPoint(fr.left + 3, y) : null;
        const r = !p && d.caretRangeFromPoint ? d.caretRangeFromPoint(fr.left + 3, y) : null;
        const node = p?.offsetNode ?? r?.startContainer;
        const offset = p?.offset ?? r?.startOffset ?? 0;
        if (!node || node.nodeType !== Node.TEXT_NODE || !node.parentElement || node.parentElement.parentElement !== el) continue;
        const i = Array.prototype.indexOf.call(el.children, node.parentElement);
        if (i >= 0) return { block: s.start + i, offset: wordStart(blocks![s.start + i]!.text, offset) };
      }
      for (let i = 0; i < el.children.length; i++)
        for (const q of Array.from(el.children[i]!.getClientRects())) if (q.right > fr.left + 2 && q.left < fr.right - 2) return { block: s.start + i, offset: 0 };
      return { block: s.start, offset: 0 };
    };
    let chosen: SpeechSynthesisVoice | null = null;
    const choose = () => {
      chosen = pickVoice(window.speechSynthesis?.getVoices() ?? [], navigator.language || "en-US");
    };
    const speakNext = () => {
      const synth = window.speechSynthesis;
      if (!v.on || !v.playing || !synth || !blocks) return;
      while (v.block < blocks.length && v.offset >= blocks[v.block]!.text.length) {
        v.block++;
        v.offset = 0;
      }
      if (v.block >= blocks.length) return stopVoice();
      if (!chosen) choose();
      const block = v.block;
      const text = blocks[block]!.text;
      const from = v.offset;
      const end = chunkEnd(text, from);
      const u = new SpeechSynthesisUtterance(text.slice(from, end));
      u.rate = v.rate;
      if (chosen) {
        u.voice = chosen;
        u.lang = chosen.lang;
      }
      u.onstart = () => show.current(block, from, from, end);
      // Words (where the voice reports them) keep the page turning in the middle of a long sentence.
      u.onboundary = (e) => {
        if (v.utter !== u || (e.name && e.name !== "word")) return;
        v.spoken = from + e.charIndex;
        show.current(block, from + e.charIndex, from, end);
      };
      u.onend = () => {
        if (v.utter !== u) return;
        v.utter = null;
        v.offset = end;
        v.spoken = end;
        speakNext();
      };
      u.onerror = (e) => {
        if (v.utter !== u) return;
        v.utter = null;
        if (e.error === "interrupted" || e.error === "canceled") return;
        v.playing = false;
        report("paused");
      };
      v.utter = u;
      v.spoken = from;
      synth.speak(u);
    };
    const hush = () => {
      v.utter = null;
      window.speechSynthesis?.cancel();
    };
    const stopVoice = () => {
      v.on = false;
      v.playing = false;
      v.restart = false;
      v.follow = null;
      hush();
      if (typeof CSS !== "undefined" && "highlights" in CSS) CSS.highlights.delete("book-reading");
      report("off");
    };
    // Some voices ignore a new piece queued in the same moment as a cancel.
    const startSoon = () => window.setTimeout(speakNext, 60);
    restartVoice.current = () => {
      if (!v.on) return;
      hush();
      const at = firstOnPage();
      v.block = at.block;
      v.offset = at.offset;
      if (v.playing) startSoon();
    };
    const speech = {
      start: (rate: number) => {
        if (!window.speechSynthesis || !blocks) return;
        v.rate = rate;
        v.on = true;
        v.playing = true;
        const at = firstOnPage();
        v.block = at.block;
        v.offset = at.offset;
        hush();
        report("playing");
        startSoon();
      },
      pause: () => {
        if (!v.on) return;
        v.playing = false;
        hush();
        v.offset = wordStart(blocks?.[v.block]?.text ?? "", v.spoken);
        report("paused");
      },
      resume: () => {
        if (!v.on) return;
        v.playing = true;
        report("playing");
        startSoon();
      },
      stop: stopVoice,
      setRate: (rate: number) => {
        v.rate = rate;
        if (!v.on || !v.playing) return;
        hush();
        v.offset = wordStart(blocks?.[v.block]?.text ?? "", v.spoken);
        startSoon();
      },
    };
    window.speechSynthesis?.addEventListener?.("voiceschanged", choose);

    register({
      speech,
      prev: () => {
        userTurn();
        turn(-1);
      },
      next: () => {
        userTurn();
        turn(1);
      },
      drag: (dx) => {
        const c = cur.current;
        const el = inner.current;
        if (!el) return;
        // At either end of the book the page only gives a little.
        const end = (dx > 0 && c.page === 0 && c.sec === 0) || (dx < 0 && c.page === c.pages - 1 && c.sec === sections.length - 1);
        el.style.transition = "";
        el.style.transform = `translateX(${-c.page * c.step + (end ? dx * 0.25 : dx)}px)`;
      },
      settle: (d) => {
        if (d) userTurn();
        turn(d);
      },
      goTo: (f) => {
        userTurn();
        const l = locate(f);
        jump(l.sec, l.frac);
      },
      goToHref: (href) => {
        userTurn();
        const s = Number(/^#s(\d+)$/.exec(href)?.[1]);
        if (Number.isInteger(s) && s >= 0 && s < sections.length) jump(s, 0);
      },
    });
    return () => {
      window.speechSynthesis?.removeEventListener?.("voiceschanged", choose);
      register(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [register, sections]);

  const stack = READER_FONTS[prefs.font].stack ?? READER_FONTS.serif.stack;
  const shown = blocks && sec ? blocks.slice(sec.start, sec.end) : [];
  return (
    // `overflow: clip` (and the reset) so nothing, such as a selection dragged past the edge, can scroll the pages sideways.
    <div ref={frame} className="size-full overflow-clip" onScroll={(e) => (e.currentTarget.scrollLeft = 0)} onClick={() => !window.getSelection()?.toString() && onTap()}>
      {/* The words being read aloud. */}
      <style>{"::highlight(book-reading){background-color:rgb(234 179 8 / 0.28);color:inherit}"}</style>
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
