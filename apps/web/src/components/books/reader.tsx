"use client";
import { KIT, cn } from "@wonder/ui";
import { BookOpen, ChevronLeft, ChevronRight, Headphones, List, Loader2, Maximize2, Minimize2, Pause, Play, Plus, Type, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import type { BookFormat } from "@/lib/books/formats";
import { lookupWord } from "@/lib/books/dictionary";
import { FLOW_MAX_BLOCKS, packBlocks, unpackBlocks, type FlowBlock, type PackedBlocks } from "@/lib/books/flow";
import { cacheGet, cachePut } from "@/lib/books/local-cache";
import { SPEEDS } from "@/lib/books/read-aloud";
import { LookUp } from "./look-up";
import { useFullscreen } from "./use-fullscreen";
import { DEFAULT_PREFS, READER_FONTS, READER_THEMES, TEXT_SIZES, cleanPrefs, nearestSize, type ReaderFont, type ReaderHandle, type ReaderPrefs, type ReaderState, type ReaderTheme, type SpeechState, type TocItem } from "./reader-types";

/**
 * The reader (docs/books.md › Reader): a book, full screen, and nothing else. It covers the app chrome instead of
 * leaving the app layout, so music keeps playing. Tap or click the middle: the floating controls fade away and the
 * reader takes the whole screen where the browser allows it; tap again and they fade back. The edges, a swipe, or the
 * arrow keys turn the page. Paper, text size and typeface are the reader's own and remembered on the device; the place
 * in the book is saved to the shelf. Each format's engine loads only when that format opens.
 */
const Opening = () => null;
const EpubView = dynamic(() => import("./reader-epub"), { ssr: false, loading: Opening });
const PdfView = dynamic(() => import("./reader-pdf"), { ssr: false, loading: Opening });
const FlowView = dynamic(() => import("./reader-flow"), { ssr: false, loading: Opening });

const PREFS_KEY = "wc.reader.prefs";
const EMPTY = new Uint8Array(0);
const pct = (p: number) => `${Math.round(p * 100)}%`;

/** Bump when `pdf-reflow.ts` changes what it makes, so books reflowed by an older version are made again. */
const REFLOW_VERSION = "3";

/** Trying a found book before it is on the shelf: Close instead of Back, Save to shelf instead of Full screen, no place kept. */
export interface ReaderPreview {
  onClose: () => void;
  onSave: () => void;
  saving: boolean;
}

export function Reader({ id, title, author, format, fileUrl, version, position, progress, preview }: { id: string; title: string; author: string | null; format: BookFormat; fileUrl: string | null; version: string; position: string | null; progress: number; preview?: ReaderPreview }) {
  const trial = !!preview;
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
  const [start, setStart] = useState({ position, progress });
  // A PDF reads as reflowed text (like a Kindle) unless the creator chose its pages, or it has no real text (a scan).
  const [noText, setNoText] = useState(false);
  const reflowPdf = format === "pdf" && prefs.pdf === "text" && !noText;
  const textual = format !== "pdf" || reflowPdf;
  // Scrolling down through the book instead of turning pages (text views and EPUB).
  const scrolling = textual && prefs.flow === "scroll";
  const scrollingRef = useRef(scrolling);
  useEffect(() => {
    scrollingRef.current = scrolling;
  }, [scrolling]);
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

  // Opening fast (docs/books.md › Reader › Opening fast). A PDF reflowed before opens straight from this device,
  // without downloading or reading the file. Otherwise the file comes from this device's cache or from storage; a PDF
  // then shows its original pages at once while its words are reflowed in the background, and switches when ready.
  const [reflowed, setReflowed] = useState<FlowBlock[] | null>(null);
  const [checked, setChecked] = useState(format !== "pdf");
  const [fitting, setFitting] = useState<number | null>(null);
  const reflowKey = `${version}:${REFLOW_VERSION}`;
  useEffect(() => {
    if (format !== "pdf") return;
    let dead = false;
    void cacheGet<PackedBlocks>("reflow", id, reflowKey).then((packed) => {
      if (dead) return;
      const b = packed ? unpackBlocks(packed) : [];
      if (b.length) setReflowed(b);
      setChecked(true);
    });
    return () => {
      dead = true;
    };
  }, [format, id, reflowKey]);

  const needFile = checked && !(reflowPdf && reflowed);
  useEffect(() => {
    if (!fileUrl || !needFile || bytes) return;
    const ctl = new AbortController();
    void (async () => {
      const local = await cacheGet<Uint8Array>("files", id, version);
      if (ctl.signal.aborted) return;
      if (local) return setBytes(local);
      try {
        const r = await fetch(fileUrl, { signal: ctl.signal });
        if (!r.ok) throw new Error("fetch");
        const b = new Uint8Array(await r.arrayBuffer());
        setBytes(b);
        void cachePut("files", id, version, b);
      } catch {
        if (!ctl.signal.aborted) setError("We couldn't load this book. Check your connection and try again.");
      }
    })();
    return () => ctl.abort();
  }, [fileUrl, attempt, needFile, bytes, id, version]);

  const where = useRef(state.progress);
  useEffect(() => {
    where.current = state.progress;
  }, [state.progress]);
  const wantReflow = format === "pdf" && prefs.pdf === "text" && !noText && !reflowed && !!bytes;
  useEffect(() => {
    if (!wantReflow || !bytes) return;
    const ctl = new AbortController();
    void (async () => {
      try {
        // In background workers, several at once; where those can't run, here, a few pages at a time.
        const read = async (): Promise<PackedBlocks | null> => {
          try {
            const { reflowInWorkers } = await import("@/lib/books/reflow-in-workers");
            return await reflowInWorkers(bytes, setFitting, ctl.signal);
          } catch (e) {
            if (ctl.signal.aborted) throw e;
          }
          const [{ openPdf, pdfTextPages }, { hasReadableText, reflow }] = await Promise.all([import("@/lib/books/pdf"), import("@/lib/books/pdf-reflow")]);
          const doc = await openPdf(bytes.slice());
          try {
            const pages = await pdfTextPages(doc, setFitting, ctl.signal);
            return hasReadableText(pages) ? packBlocks(reflow(pages)) : null;
          } finally {
            await doc.destroy();
          }
        };
        setFitting(0);
        const found = await read();
        if (ctl.signal.aborted) return;
        if (!found) return setNoText(true);
        const blocks = unpackBlocks(found).slice(0, FLOW_MAX_BLOCKS);
        // Carry on from where the original pages had got to.
        setStart({ position: null, progress: where.current });
        setReady(false);
        setToc([]);
        setReflowed(blocks);
        void cachePut("reflow", id, reflowKey, found);
      } catch {
        /* the original pages stay */
      } finally {
        if (!ctl.signal.aborted) setFitting(null);
      }
    })();
    return () => ctl.abort();
  }, [wantReflow, bytes, id, reflowKey]);

  // Keep the place: a moment after each turn, and when the page is left.
  const saved = useRef(position ?? "");
  const pending = useRef<ReaderState | null>(null);
  const flush = useCallback(() => {
    const s = pending.current;
    if (trial || !s || !s.position || s.position === saved.current) return;
    saved.current = s.position;
    pending.current = null;
    void fetch(`/api/v1/books/${id}`, { method: "PATCH", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ position: s.position, progress: Math.round(s.progress * 10000) / 10000 }) }).catch(() => undefined);
  }, [id, trial]);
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

  // Look up: a word pressed and held (or double-clicked) shows its meaning.
  const [word, setWord] = useState<string | null>(null);
  const wordRef = useRef<string | null>(null);
  useEffect(() => {
    wordRef.current = word;
  }, [word]);
  const onWord = useCallback((text: string) => {
    const w = lookupWord(text);
    if (w && w !== wordRef.current) setWord(w);
  }, []);
  const mainRef = useRef<HTMLElement>(null);
  // A press held on a page-turn zone means the word under it (the zones cover the outer quarters of the text).
  const holdWord = useCallback((x: number, y: number) => {
    const text = selectWordAt(x, y);
    if (text) onWord(text);
  }, [onWord]);
  useEffect(() => {
    // PDF and text pages select in this document; the EPUB's frames report through onWord.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onChange = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const sel = document.getSelection();
        if (!sel || sel.isCollapsed || !sel.anchorNode || !mainRef.current?.contains(sel.anchorNode)) return;
        onWord(sel.toString());
      }, 450);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [onWord]);

  // The page turn: the new page swings in from the side it came from, hinged at the spine. Only for a turn (an edge,
  // a swipe, a key), never for a jump through the slider or the contents, and not at all under reduced motion.
  const pageRef = useRef<HTMLDivElement>(null);
  const turning = useRef<1 | -1 | null>(null);
  // A swipe that turned: the old page waits where the finger left it until the new one is there, then the new one
  // slides in from that side. Never a frame of the old page snapping back.
  const swiped = useRef<{ dir: 1 | -1; timer: number } | null>(null);
  const lastProgress = useRef<number | null>(null);
  useLayoutEffect(() => {
    const before = lastProgress.current;
    lastProgress.current = state.progress;
    const asked = turning.current;
    turning.current = null;
    const el = pageRef.current;
    // A view that slides its own pages (text, reflowed PDFs) has already moved; a scrolled book has no pages to turn.
    if (handle.current?.settle || scrollingRef.current) return;
    const swipe = swiped.current;
    if (swipe && el && before !== null && state.progress !== before) {
      swiped.current = null;
      window.clearTimeout(swipe.timer);
      el.style.transform = "";
      el.style.opacity = "";
      el.style.willChange = "";
      if (typeof el.animate === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        el.animate([{ transform: `translateX(${swipe.dir * Math.min(120, el.clientWidth * 0.3)}px)`, opacity: 0.35 }, { transform: "translateX(0)", opacity: 1 }], { duration: 220, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
      return;
    }
    if (before === null || !state.position) return;
    const delta = state.progress - before;
    // A swipe inside the book's own frames turns without telling the shell: read the direction from the move.
    const dir = asked ?? (delta !== 0 && Math.abs(delta) < 0.05 ? (delta > 0 ? 1 : -1) : null);
    if (!dir || !el || typeof el.animate !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate(
      [
        { transformOrigin: dir > 0 ? "0% 50%" : "100% 50%", transform: `perspective(1600px) translateX(${dir * 36}px) rotateY(${dir * -14}deg)`, opacity: 0.25 },
        { transformOrigin: dir > 0 ? "0% 50%" : "100% 50%", transform: "perspective(1600px) translateX(0) rotateY(0deg)", opacity: 1 },
      ],
      { duration: 260, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
    );
  }, [state.position, state.progress]);

  const turn = useCallback((dir: 1 | -1) => {
    turning.current = dir;
    if (dir > 0) handle.current?.next();
    else handle.current?.prev();
    setBars(false);
    setPanel("none");
    setWord(null);
  }, []);

  // Swiping: the page follows the finger as soon as it moves sideways, and turns on a short drag or a quick flick;
  // anything less springs back. Vertical moves (scrolling a tall PDF page) and long presses are left alone.
  const swipedAt = useRef(0);
  const gesture = useRef<{ active: boolean; dead: boolean } | null>(null);
  const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const onDrag = useCallback(
    (phase: "start" | "move" | "end" | "cancel", dx: number, dy: number, ms: number) => {
      // A scrolled book moves with the browser's own scrolling: no sideways swipes.
      if (scrollingRef.current) return void (gesture.current = null);
      const el = pageRef.current;
      const own = handle.current?.settle ? handle.current : null;
      if (phase === "cancel") {
        // A second finger: this is a pinch, not a swipe.
        const g = gesture.current;
        gesture.current = null;
        if (g?.active) {
          if (own) own.settle?.(0);
          else if (el) {
            el.style.transform = "";
            el.style.opacity = "";
            el.style.willChange = "";
          }
        }
        return;
      }
      if (phase === "start") {
        gesture.current = { active: false, dead: false };
        return;
      }
      const g = gesture.current;
      if (!g || g.dead) return;
      if (phase === "move") {
        if (!g.active) {
          if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) g.active = true;
          else if (Math.abs(dy) > 12) g.dead = true;
        }
        if (g.active && own) own.drag?.(dx);
        else if (g.active && el && !reduceMotion()) {
          const w = el.clientWidth || 400;
          el.style.willChange = "transform, opacity";
          el.style.transform = `translateX(${dx}px)`;
          el.style.opacity = String(1 - Math.min(0.45, (Math.abs(dx) / w) * 0.7));
        }
        return;
      }
      gesture.current = null;
      const speed = Math.abs(dx) / Math.max(1, ms);
      const sideways = Math.abs(dx) > Math.abs(dy) * 1.2;
      const turns = sideways && (Math.abs(dx) > 30 || (Math.abs(dx) > 12 && speed > 0.25));
      if (own) {
        if (g.active || turns) swipedAt.current = Date.now();
        if (turns) {
          setBars(false);
          setPanel("none");
          setWord(null);
        }
        own.settle?.(turns ? (dx < 0 ? 1 : -1) : 0);
        return;
      }
      const from = el?.style.transform;
      const springBack = () => {
        if (!el) return;
        const at = el.style.transform;
        el.style.transform = "";
        el.style.opacity = "";
        el.style.willChange = "";
        if (at && typeof el.animate === "function") el.animate([{ transform: at }, { transform: "translateX(0)" }], { duration: 180, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
      };
      if (turns) {
        swipedAt.current = Date.now();
        if (el && from) {
          // Held until the new page arrives (see above); at the end of the book nothing comes, so it springs back.
          if (swiped.current) window.clearTimeout(swiped.current.timer);
          const dir = dx < 0 ? 1 : -1;
          swiped.current = { dir, timer: window.setTimeout(() => {
            swiped.current = null;
            springBack();
          }, 900) };
        }
        turn(dx < 0 ? 1 : -1);
      } else {
        if (g.active) swipedAt.current = Date.now();
        springBack();
      }
    },
    [turn],
  );
  // Pinching changes the text size, a step at a time (Small, Medium, Large, Extra large), the same setting as in Page and
  // text: the page grows or shrinks a little under the fingers, the size it will take shows, and it is set on lifting.
  // A pinch never turns the page or looks up a word.
  const pinching = useRef<{ from: number; to: number } | null>(null);
  const [pinchTo, setPinchTo] = useState<string | null>(null);
  const pinchTimer = useRef<number | undefined>(undefined);
  const sizeRef = useRef(prefs.size);
  useEffect(() => {
    sizeRef.current = prefs.size;
  }, [prefs.size]);
  const setSize = useCallback((size: number) => change({ size }), []);
  const onPinch = useCallback((phase: "start" | "move" | "end", scale: number) => {
    const el = pageRef.current;
    if (phase === "start") {
      onDrag("cancel", 0, 0, 0);
      const i = Math.max(0, TEXT_SIZES.findIndex((o) => o.size === nearestSize(sizeRef.current)));
      pinching.current = { from: i, to: i };
      window.getSelection()?.removeAllRanges();
      setWord(null);
      window.clearTimeout(pinchTimer.current);
      setPinchTo(TEXT_SIZES[i]!.label);
      return;
    }
    const p = pinching.current;
    if (!p) return;
    if (phase === "move") {
      // One pinch, one step: about a sixth wider for the next size up, a sixth narrower for the next size down.
      const step = scale > 1.15 ? 1 : scale < 0.87 ? -1 : 0;
      const to = Math.min(TEXT_SIZES.length - 1, Math.max(0, p.from + step));
      if (to !== p.to) {
        p.to = to;
        setPinchTo(TEXT_SIZES[to]!.label);
      }
      if (el && !reduceMotion()) {
        el.style.transformOrigin = "50% 40%";
        el.style.transform = `scale(${Math.min(1.15, Math.max(0.88, scale))})`;
      }
      return;
    }
    pinching.current = null;
    swipedAt.current = Date.now();
    // Whatever a finger may have started selecting is not a word to look up.
    window.getSelection()?.removeAllRanges();
    setWord(null);
    if (el) {
      el.style.transform = "";
      el.style.transformOrigin = "";
    }
    if (p.to !== p.from) setSize(TEXT_SIZES[p.to]!.size);
    pinchTimer.current = window.setTimeout(() => setPinchTo(null), 700);
  }, [onDrag, setSize]);

  const finger = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinchFrom = useRef<number | null>(null);
  const spread = () => {
    const [a, b] = [...touches.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const fingerHandlers = {
    onPointerDown: (e: React.PointerEvent) => {
      // Only a finger on the page itself: never the controls, the slider or an open card.
      if (e.pointerType !== "touch" || (e.target as Element).closest("header,footer,nav,section,input")) return;
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 2 && textual) {
        finger.current = null;
        pinchFrom.current = Math.max(1, spread());
        onPinch("start", 1);
        return;
      }
      if (!e.isPrimary) return;
      finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
      onDrag("start", 0, 0, 0);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchFrom.current !== null) return void (touches.current.size >= 2 && onPinch("move", spread() / pinchFrom.current));
      const f = finger.current;
      if (f && f.id === e.pointerId) onDrag("move", e.clientX - f.x, e.clientY - f.y, e.timeStamp - f.t);
    },
    onPointerUp: (e: React.PointerEvent) => {
      touches.current.delete(e.pointerId);
      if (pinchFrom.current !== null) {
        if (touches.current.size < 2) {
          pinchFrom.current = null;
          onPinch("end", 1);
        }
        return;
      }
      const f = finger.current;
      if (!f || f.id !== e.pointerId) return;
      finger.current = null;
      onDrag("end", e.clientX - f.x, e.clientY - f.y, e.timeStamp - f.t);
    },
    onPointerCancel: (e: React.PointerEvent) => {
      touches.current.delete(e.pointerId);
      if (pinchFrom.current !== null && touches.current.size < 2) {
        pinchFrom.current = null;
        onPinch("end", 1);
      }
      if (!finger.current) return;
      finger.current = null;
      onDrag("end", 0, 0, 1);
    },
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(input|textarea|select)$/i.test(el.tagName)) return;
      if (e.key === "Escape") {
        // Escape closes what is open; with nothing open it shows or hides the bars.
        if (wordRef.current) setWord(null);
        else if (panelRef.current !== "none") setPanel("none");
        else setBars((b) => !b);
        return;
      }
      if (scrollingRef.current && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        // The arrow keys scroll a few lines, as on any page.
        const box = mainRef.current?.querySelector<HTMLElement>(".overflow-y-auto");
        if (box && !box.contains(el)) {
          e.preventDefault();
          box.scrollBy({ top: e.key === "ArrowDown" ? 60 : -60 });
        }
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

  const [canListen, setCanListen] = useState(false);
  const [speech, setSpeech] = useState<SpeechState>("off");
  const register = useCallback((h: ReaderHandle | null) => {
    handle.current = h;
    setCanListen(!!h?.speech && typeof window !== "undefined" && "speechSynthesis" in window);
    if (!h) setSpeech("off");
  }, []);

  // Listening (docs/books.md › Reader › Listen): the device's own voice reads from the first words on the page, the
  // pages turn with it, and Read goes back to the page where it got to. The speed is remembered on this device.
  const [rate, setRate] = useState(1);
  useEffect(() => {
    const saved = Number(localStorage.getItem("wc-reader-rate"));
    if ((SPEEDS as readonly number[]).includes(saved)) setRate(saved); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  const nextRate = () => {
    const r = SPEEDS[(SPEEDS.indexOf(rate as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!;
    setRate(r);
    localStorage.setItem("wc-reader-rate", String(r));
    handle.current?.speech?.setRate(r);
  };
  useEffect(() => {
    if (speech !== "playing") return;
    // Keep the screen on while listening (a sleeping phone may stop the voice), where the browser allows it.
    let lock: { release(): Promise<void> } | null = null;
    let gone = false;
    const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } };
    void nav.wakeLock
      ?.request("screen")
      .then((l) => (gone ? void l.release() : (lock = l)))
      .catch(() => undefined);
    return () => {
      gone = true;
      void lock?.release().catch(() => undefined);
    };
  }, [speech]);
  useEffect(() => {
    // The phone's lock screen and headphone buttons can pause and carry on.
    const ms = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;
    if (!ms || speech === "off") return;
    try {
      ms.metadata = new MediaMetadata({ title, artist: author ?? "" });
      ms.playbackState = speech === "playing" ? "playing" : "paused";
      ms.setActionHandler("play", () => handle.current?.speech?.resume());
      ms.setActionHandler("pause", () => handle.current?.speech?.pause());
      ms.setActionHandler("stop", () => handle.current?.speech?.stop());
    } catch {
      /* not every action is supported everywhere */
    }
    return () => {
      try {
        ms.setActionHandler("play", null);
        ms.setActionHandler("pause", null);
        ms.setActionHandler("stop", null);
        ms.playbackState = "none";
      } catch {
        /* as above */
      }
    };
  }, [speech, title, author]);

  // A tap in the middle: hiding the controls also takes the whole screen (where the browser allows it), unless the
  // creator has left full screen during this visit; showing them leaves full screen alone.
  const root = useRef<HTMLDivElement>(null);
  const full = useFullscreen(root);
  const stayWindowed = useRef(false);
  const wasFull = useRef(false);
  useEffect(() => {
    if (wasFull.current && !full.active) stayWindowed.current = true;
    wasFull.current = full.active;
  }, [full.active]);
  const showing = useRef(true);
  useEffect(() => {
    showing.current = bars || panel !== "none";
  }, [bars, panel]);
  const { enter: enterFull, exit: exitFull } = full;
  const onTap = useCallback(() => {
    // The lift at the end of a swipe is not a tap.
    if (Date.now() - swipedAt.current < 450) return;
    const hide = showing.current;
    setPanel("none");
    setWord(null);
    setBars(!hide);
    if (hide && !stayWindowed.current) void enterFull();
  }, [enterFull]);
  const toggleFull = () => {
    if (full.active) {
      stayWindowed.current = true;
      void exitFull();
    } else {
      stayWindowed.current = false;
      void enterFull();
      setBars(false);
      setPanel("none");
    }
  };
  const onReady = useCallback(() => setReady(true), []);

  // One fade for all the controls; hidden, they ignore taps but come back for a keyboard (focus-within).
  const fade = "pointer-events-none absolute inset-x-0 z-20 flex justify-between gap-2 px-3 motion-safe:transition-opacity motion-safe:duration-[240ms] focus-within:opacity-100";
  const glass = { background: t.dark ? "rgb(34 32 46 / 0.74)" : "rgb(255 255 255 / 0.74)", borderColor: t.line, color: t.ink };
  const glassCls = "rounded-full border shadow-[0_10px_28px_-14px_rgb(0_0_0/0.4)] backdrop-blur-xl backdrop-saturate-150";
  const iconBtn = "inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-current";
  const shown = bars || panel !== "none" || !ready;
  const live = shown ? "pointer-events-auto" : "pointer-events-none focus-within:pointer-events-auto";

  return (
    <div ref={root} className="fixed inset-0 z-[70] select-none overflow-hidden" style={{ background: t.bg, color: t.ink, touchAction: textual ? "pan-y" : "pan-y pinch-zoom" }} data-reader-theme={prefs.theme} {...fingerHandlers}>
      {t.grain ? <div aria-hidden className="pointer-events-none absolute inset-0 opacity-60 mix-blend-multiply" style={{ backgroundImage: `url(${KIT.texture.texturePaper.svg})`, backgroundSize: "512px" }} /> : null}

      {/* The page. Its margins never move when the bars come and go. */}
      <main ref={mainRef} className="absolute inset-x-0 bottom-[calc(2.5rem+env(safe-area-inset-bottom))] top-[calc(3rem+env(safe-area-inset-top))] select-text">
        <div ref={pageRef} className={cn("mx-auto size-full", format === "pdf" && !reflowPdf ? "max-w-[1100px] px-0 sm:px-4" : "max-w-[1180px] px-5 sm:px-10")}>
          {bytes && !error && format === "epub" ? <EpubView key={prefs.flow} bytes={bytes} start={start.position} startProgress={start.progress} prefs={prefs} register={register} onState={setState} onToc={setToc} onTap={onTap} onWord={onWord} onDrag={onDrag} onPinch={onPinch} onReady={onReady} onError={setError} /> : null}
          {bytes && !error && format === "pdf" && !(reflowPdf && reflowed) ? <PdfView bytes={bytes} start={start.position} startProgress={start.progress} prefs={prefs} register={register} onState={setState} onToc={setToc} onTap={onTap} onReady={onReady} onError={setError} /> : null}
          {!error && format === "pdf" && reflowPdf && reflowed ? <FlowView key={`pdf-text-${prefs.flow}`} bytes={EMPTY} ready={reflowed} format="pdf" start={start.position} startProgress={start.progress} prefs={prefs} register={register} onState={setState} onToc={setToc} onTap={onTap} onReady={onReady} onError={setError} onSpeech={setSpeech} /> : null}
          {bytes && !error && (format === "txt" || format === "docx") ? <FlowView key={`${format}-${prefs.flow}`} bytes={bytes} start={start.position} startProgress={start.progress} prefs={prefs} register={register} onState={setState} onToc={setToc} onTap={onTap} onReady={onReady} onError={setError} onSpeech={setSpeech} format={format} /> : null}
        </div>
      </main>

      {speech !== "off" ? (
        <div role="group" aria-label="Listening" className={cn(glassCls, "absolute left-1/2 z-20 flex h-11 -translate-x-1/2 items-center gap-0.5 px-1 motion-safe:transition-[bottom] motion-safe:duration-200", shown && ready ? "bottom-[calc(3.6rem+env(safe-area-inset-bottom))]" : "bottom-[calc(0.125rem+env(safe-area-inset-bottom))]")} style={glass}>
          <button type="button" aria-label={speech === "playing" ? "Pause" : "Play"} onClick={() => (speech === "playing" ? handle.current?.speech?.pause() : handle.current?.speech?.resume())} className={iconBtn}>
            {speech === "playing" ? <Pause className="size-5" aria-hidden /> : <Play className="size-5" aria-hidden />}
          </button>
          <button type="button" aria-label={`Speed ${rate} times, change`} onClick={nextRate} className="h-11 min-w-11 rounded-full px-2 text-[13px] font-semibold tabular-nums hover:bg-current/10">
            {rate}×
          </button>
          <button type="button" onClick={() => handle.current?.speech?.stop()} className="flex h-11 items-center gap-1.5 rounded-full pl-2.5 pr-3.5 text-[13.5px] font-medium hover:bg-current/10">
            <BookOpen className="size-[18px]" aria-hidden />
            Read
          </button>
        </div>
      ) : null}

      {pinchTo ? (
        <p role="status" className="pointer-events-none absolute inset-x-0 top-[calc(4rem+env(safe-area-inset-top))] z-20 mx-auto w-fit rounded-full border px-3.5 py-1.5 text-[13px] font-medium shadow-sm backdrop-blur" style={{ background: t.dark ? "rgb(34 32 46 / 0.85)" : "rgb(255 255 255 / 0.85)", borderColor: t.line, color: t.ink }}>
          Text size · {pinchTo}
        </p>
      ) : null}

      {fitting !== null && ready && !error ? (
        <p role="status" className="pointer-events-none absolute inset-x-0 bottom-[calc(3.9rem+env(safe-area-inset-bottom))] z-10 mx-auto w-fit rounded-full border px-3 py-1 text-[12px] tabular-nums shadow-sm backdrop-blur" style={{ background: t.dark ? "rgb(34 32 46 / 0.8)" : "rgb(255 255 255 / 0.8)", borderColor: t.line, color: t.muted }}>
          Fitting pages to your screen · {pct(fitting)}
        </p>
      ) : null}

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
      {ready && !error && !scrolling ? (
        <>
          <Edge dir={-1} onTurn={turn} onHold={holdWord} swiped={swipedAt} pinching={pinching} />
          <Edge dir={1} onTurn={turn} onHold={holdWord} swiped={swipedAt} pinching={pinching} />
        </>
      ) : null}

      {/* The controls float over the page, Apple Books style, and fade away together. Nothing else sits on the page. */}
      <header className={cn(fade, "top-0 items-start pt-[calc(0.5rem+env(safe-area-inset-top))]", shown ? "opacity-100" : "opacity-0")}>
        <span className={cn(glassCls, "shrink-0", live)} style={glass}>
          {preview ? (
            <button type="button" aria-label="Close this book" onClick={preview.onClose} className={iconBtn}>
              <X className="size-[18px]" aria-hidden />
            </button>
          ) : (
            <BackLink variant="icon" home="/books" homeLabel="your shelf" onBeforeLeave={flush} className="text-current hover:bg-current/10" />
          )}
        </span>
        <div className={cn(glassCls, "min-w-0 max-w-[min(30rem,62%)] px-4 py-1.5 text-center", live)} style={glass}>
          <h1 className="truncate font-display text-[15px] leading-tight">{title}</h1>
          {format === "epub" && state.label ? (
            <p className="truncate text-[12px]" style={{ color: t.muted }}>{state.label}</p>
          ) : author ? (
            <p className="truncate text-[12px]" style={{ color: t.muted }}>{author}</p>
          ) : null}
        </div>
        {preview ? (
          <span className={cn("shrink-0 rounded-full shadow-[0_10px_28px_-14px_rgb(0_0_0/0.5)]", live)}>
            <button type="button" onClick={preview.onSave} disabled={preview.saving} aria-busy={preview.saving} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-accent px-4 text-[14px] font-semibold text-white hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-80">
              {preview.saving ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}
              {preview.saving ? "Saving…" : "Save to shelf"}
            </button>
          </span>
        ) : full.supported ? (
          <span className={cn(glassCls, "shrink-0", live)} style={glass}>
            <button type="button" aria-label={full.active ? "Exit full screen" : "Full screen"} aria-pressed={full.active} onClick={toggleFull} className={iconBtn}>
              {full.active ? <Minimize2 className="size-[18px]" aria-hidden /> : <Maximize2 className="size-[18px]" aria-hidden />}
            </button>
          </span>
        ) : (
          <span aria-hidden className="size-11 shrink-0" />
        )}
      </header>

      <footer className={cn(fade, "bottom-0 items-end pb-[calc(0.5rem+env(safe-area-inset-bottom))]", shown && ready ? "opacity-100" : "opacity-0")}>
        <div className={cn(glassCls, "flex h-11 min-w-0 max-w-[560px] flex-1 items-center gap-3 pl-4 pr-3 sm:mx-auto", live)} style={glass}>
          <span className="hidden min-w-0 max-w-[40%] truncate text-[12.5px] sm:block" style={{ color: t.muted }}>
            {state.label || title}
          </span>
          <input
            type="range"
            min={0}
            max={10000}
            step={1}
            value={Math.round(state.progress * 10000)}
            aria-label="Place in the book"
            aria-valuetext={`${pct(state.progress)} read`}
            onChange={(e) => handle.current?.goTo(Number(e.target.value) / 10000)}
            className="h-11 min-w-[96px] flex-1 cursor-pointer"
            style={{ accentColor: t.link }}
          />
          <span className="text-right text-[12.5px] tabular-nums" style={{ color: t.muted }}>
            {format !== "epub" && state.label ? <span className="sm:hidden">{state.label.replace(/^Page /, "")}</span> : null}
            <span className={cn(format !== "epub" && state.label && "hidden sm:inline")}>{pct(state.progress)}</span>
          </span>
        </div>
        <div className={cn(glassCls, "flex shrink-0", live)} style={glass}>
          {canListen && speech === "off" ? (
            <button
              type="button"
              aria-label="Listen"
              onClick={() => {
                setPanel("none");
                setWord(null);
                handle.current?.speech?.start(rate);
              }}
              className={iconBtn}
            >
              <Headphones className="size-5" aria-hidden />
            </button>
          ) : null}
          {toc.length ? (
            <button type="button" aria-label="Contents" aria-expanded={panel === "contents"} onClick={() => setPanel((p) => (p === "contents" ? "none" : "contents"))} className={iconBtn}>
              <List className="size-5" aria-hidden />
            </button>
          ) : null}
          <button type="button" aria-label="Page and text" aria-expanded={panel === "display"} onClick={() => setPanel((p) => (p === "display" ? "none" : "display"))} className={iconBtn}>
            <Type className="size-5" aria-hidden />
          </button>
        </div>
      </footer>

      {panel === "display" ? (
        <section aria-label="Page and text" className="absolute bottom-[calc(3.75rem+env(safe-area-inset-bottom))] right-3 z-30 w-[min(20rem,calc(100vw-1rem))] rounded-2xl border p-3 shadow-[0_18px_44px_-16px_rgb(0_0_0/0.45)]" style={{ background: t.dark ? "#211f2d" : "#ffffff", borderColor: t.line, color: t.ink }}>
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
          {format === "pdf" && !noText ? (
            <>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: t.muted }}>PDF</p>
              <div role="radiogroup" aria-label="PDF" className="mt-1.5 flex gap-1.5">
                {(
                  [
                    ["text", "Fill the screen"],
                    ["page", "Original pages"],
                  ] as const
                ).map(([k, label]) => {
                  const on = prefs.pdf === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        if (on) return;
                        // Open the other view at the same place in the book.
                        setStart({ position: null, progress: state.progress });
                        setReady(false);
                        change({ pdf: k });
                      }}
                      className={cn("relative h-9 flex-1 rounded-full border px-2 text-[13px] before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']", on && "font-semibold")}
                      style={{ borderColor: on ? t.link : t.line, color: on ? t.link : undefined }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
          {textual ? (
            <>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: t.muted }}>Reading</p>
              <div role="radiogroup" aria-label="Reading" className="mt-1.5 flex gap-1.5">
                {(
                  [
                    ["pages", "Turn pages"],
                    ["scroll", "Scroll"],
                  ] as const
                ).map(([k, label]) => {
                  const on = prefs.flow === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        if (on) return;
                        // Open the other view at the same place in the book.
                        setStart({ position: state.position || null, progress: state.progress });
                        setReady(false);
                        change({ flow: k });
                      }}
                      className={cn("relative h-9 flex-1 rounded-full border px-2 text-[13px] before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']", on && "font-semibold")}
                      style={{ borderColor: on ? t.link : t.line, color: on ? t.link : undefined }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: t.muted }}>Text size</p>
              <div role="radiogroup" aria-label="Text size" className="mt-1.5 grid grid-cols-4 gap-1.5">
                {TEXT_SIZES.map((o, i) => {
                  const on = nearestSize(prefs.size) === o.size;
                  return (
                    <button key={o.size} type="button" role="radio" aria-checked={on} aria-label={o.label} onClick={() => change({ size: o.size })} className={cn("flex min-h-11 flex-col items-center justify-end gap-0.5 rounded-xl border px-1 pb-1 pt-1.5 text-[11px]", on && "font-semibold")} style={{ borderColor: on ? t.link : t.line, color: on ? t.link : undefined }}>
                      <span aria-hidden className="font-display leading-none" style={{ fontSize: `${13 + i * 4}px` }}>
                        Aa
                      </span>
                      <span>{o.label}</span>
                    </button>
                  );
                })}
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

      {word ? <LookUp word={word} theme={t} onClose={() => setWord(null)} /> : null}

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

/** A page-turn zone: an outer quarter of the screen. A tap or a click turns the page; a press held on it looks up the word underneath. */
function Edge({ dir, onTurn, onHold, swiped, pinching }: { dir: 1 | -1; onTurn: (dir: 1 | -1) => void; onHold: (x: number, y: number) => void; swiped: { current: number }; pinching: { current: unknown } }) {
  const hold = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const held = useRef(false);
  const Icon = dir > 0 ? ChevronRight : ChevronLeft;
  const cancelHold = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };
  return (
    <button
      type="button"
      data-page-edge=""
      aria-label={dir > 0 ? "Next page" : "Previous page"}
      onClick={() => {
        // The click that ends a held press is not a turn.
        if (held.current) return void (held.current = false);
        // The lift at the end of a swipe or a pinch already did its work: it is not also a tap.
        if (pinching.current || Date.now() - swiped.current < 450) return;
        onTurn(dir);
      }}
      onPointerDown={(e) => {
        cancelHold();
        held.current = false;
        const { clientX: x, clientY: y } = e;
        hold.current = {
          x,
          y,
          timer: setTimeout(() => {
            hold.current = null;
            if (pinching.current) return;
            held.current = true;
            onHold(x, y);
          }, 500),
        };
      }}
      onPointerMove={(e) => {
        const h = hold.current;
        if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 10) cancelHold();
      }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onContextMenu={(e) => held.current && e.preventDefault()}
      className={cn("group absolute bottom-[calc(2.5rem+env(safe-area-inset-bottom))] [-webkit-touch-callout:none] top-[calc(3rem+env(safe-area-inset-top))] z-10 flex w-[22%] max-w-[180px] items-center focus-visible:outline-none", dir > 0 ? "right-0 justify-end pr-1" : "left-0 justify-start pl-1")}
    >
      <Icon className="size-7 opacity-0 motion-safe:transition-opacity group-hover:opacity-40 group-focus-visible:opacity-70" aria-hidden />
    </button>
  );
}

/**
 * Select the word under a point, looking through the page-turn zones and into the EPUB's frames, and return it.
 * Null when there is no text there.
 */
function selectWordAt(x: number, y: number): string | null {
  const edges = [...document.querySelectorAll<HTMLElement>("[data-page-edge]")];
  edges.forEach((e) => (e.style.pointerEvents = "none"));
  try {
    let doc: Document = document;
    let px = x;
    let py = y;
    const under = document.elementFromPoint(x, y);
    if (under instanceof HTMLIFrameElement && under.contentDocument) {
      const r = under.getBoundingClientRect();
      doc = under.contentDocument;
      px = x - r.left;
      py = y - r.top;
    }
    const d = doc as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => Range | null };
    const pos = d.caretPositionFromPoint?.(px, py);
    const range = pos ? null : d.caretRangeFromPoint?.(px, py);
    const node = pos?.offsetNode ?? range?.startContainer;
    const at = pos?.offset ?? range?.startOffset ?? 0;
    if (!node || node.nodeType !== Node.TEXT_NODE) return null;
    const text = node.textContent ?? "";
    const isWord = (c: string | undefined) => !!c && /[\p{L}\p{M}'’-]/u.test(c);
    let a = at;
    let b = at;
    while (a > 0 && isWord(text[a - 1])) a--;
    while (b < text.length && isWord(text[b])) b++;
    if (a === b) return null;
    const sel = doc.getSelection();
    const word = doc.createRange();
    word.setStart(node, a);
    word.setEnd(node, b);
    sel?.removeAllRanges();
    sel?.addRange(word);
    return text.slice(a, b);
  } finally {
    edges.forEach((e) => (e.style.pointerEvents = ""));
  }
}
