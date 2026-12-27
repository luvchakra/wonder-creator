"use client";
import { useEffect, useRef } from "react";

/** The few things of `document` a poller needs (so it can be tested without a browser). */
export interface PollDocument {
  visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

export interface PollOptions {
  /** Slow down ×1.5 after each run, up to `maxMs`: for jobs that take a while. */
  backoff?: boolean;
  maxMs?: number;
  /** How often to run once nobody has touched the page for five minutes. The next touch brings it back to `ms` at once. */
  idleMs?: number;
}

const IDLE_AFTER_MS = 5 * 60_000;

/** Tells when someone last used the page, and calls back when they do again. Injectable for tests. */
export interface PollActivity {
  lastAt(): number;
  subscribe(listener: () => void): () => void;
}

let touchedAt = Date.now();
const touched = new Set<() => void>();
const onTouch = () => {
  touchedAt = Date.now();
  for (const l of touched) l();
};
const TOUCHES = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;

const pageActivity: PollActivity = {
  lastAt: () => touchedAt,
  subscribe(listener) {
    if (!touched.size) {
      touchedAt = Date.now();
      for (const t of TOUCHES) window.addEventListener(t, onTouch, { passive: true, capture: true });
    }
    touched.add(listener);
    return () => {
      touched.delete(listener);
      if (!touched.size) for (const t of TOUCHES) window.removeEventListener(t, onTouch, { capture: true });
    };
  },
};

/**
 * Runs `task` every `ms` while the tab is visible; returns a function that stops it. Going to another tab pauses it;
 * coming back runs it at once if a full interval has passed (so stale numbers don't sit there) and restarts the wait.
 * A failing task never stops the poll (the task keeps its own last good state).
 */
export function startPolling(task: () => unknown, ms: number, opts: PollOptions = {}, doc: PollDocument = document, activity: PollActivity = pageActivity): () => void {
  const { backoff = false, maxMs = ms * 4, idleMs } = opts;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wait = ms;
  let last = Date.now();
  /** Waiting `idleMs` because nobody is using the page. */
  let resting = false;

  const schedule = (after: number) => {
    clearTimeout(timer);
    timer = setTimeout(run, after);
  };
  async function run() {
    if (stopped || doc.visibilityState !== "visible") return; // paused: coming back restarts it
    last = Date.now();
    try {
      await task();
    } catch {
      /* the task keeps its own last good state */
    }
    if (stopped) return;
    if (backoff) wait = Math.min(maxMs, Math.round(wait * 1.5));
    resting = idleMs !== undefined && Date.now() - activity.lastAt() >= IDLE_AFTER_MS;
    schedule(resting ? Math.max(wait, idleMs!) : wait);
  }
  const catchUp = () => {
    clearTimeout(timer);
    if (stopped || doc.visibilityState !== "visible") return;
    resting = false;
    wait = ms;
    const quiet = Date.now() - last;
    if (quiet >= ms) void run();
    else schedule(ms - quiet);
  };
  const unsubscribe = idleMs === undefined ? undefined : activity.subscribe(() => resting && catchUp());

  doc.addEventListener("visibilitychange", catchUp);
  if (doc.visibilityState === "visible") schedule(wait);
  return () => {
    stopped = true;
    clearTimeout(timer);
    unsubscribe?.();
    doc.removeEventListener("visibilitychange", catchUp);
  };
}

/**
 * The one way the browser polls (docs/performance.md, CLAUDE.md › Performance). Every poll is a request the small
 * database has to answer, so a poll nobody can see shouldn't happen: it runs only while the tab is visible and `active`
 * is true. The latest `task` always runs, so it can use fresh state without restarting the timer.
 */
export function usePoll(task: () => unknown, ms: number, active = true, opts: PollOptions = {}) {
  const latest = useRef(task);
  useEffect(() => {
    latest.current = task;
  });
  const { backoff, maxMs, idleMs } = opts;
  useEffect(() => {
    if (!active) return;
    return startPolling(() => latest.current(), ms, { backoff, maxMs, idleMs });
  }, [ms, active, backoff, maxMs, idleMs]);
}
