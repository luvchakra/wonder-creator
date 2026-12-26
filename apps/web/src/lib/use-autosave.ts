"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { retryDelay, sendAfterLeaving, sendOnLeave, supersede, worthRetrying } from "./keep-words";

const key = (v: unknown) => JSON.stringify(v);

export type AutosaveState = "idle" | "saving" | "saved" | "error";

/**
 * Words that save themselves (owner, 21 Oct 2026: "it should auto saved whatever is written"). Saves `value` a moment
 * after the last change, when `flush()` is called (a field losing focus), and when the tab is hidden or the page is left
 * (`leave` describes a keepalive request, so nothing typed is lost). One save at a time, always the latest value;
 * whatever changes while a save is out goes in the next round. A save that didn't get through is tried again by itself, and
 * at once when the connection returns; a refusal waits for the next change. No page refresh. The quiet status line
 * (`state`) says where it stands; there is no Save button.
 */
export function useAutosave<T>(opts: {
  value: T;
  /** What is already saved (the first render's value). */
  saved: T;
  send: (v: T) => Promise<unknown>;
  /** The request to fire when the page is left with unsaved changes. */
  leave?: (v: T) => { url: string; method: string; json: unknown };
  enabled?: boolean;
  delayMs?: number;
}) {
  const { value, send, leave, enabled = true, delayMs = 700 } = opts;
  const savedKey = useRef(key(opts.saved));
  const latest = useRef(value);
  const sendRef = useRef(send);
  const leaveRef = useRef(leave);
  const inFlight = useRef(false);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tries = useRef(0);
  const gone = useRef(false);
  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  const [state, setState] = useState<AutosaveState>("idle");
  useEffect(() => {
    latest.current = value;
    sendRef.current = send;
    leaveRef.current = leave;
  });

  const flush = useCallback(async () => {
    if (!enabled || inFlight.current) return;
    inFlight.current = true;
    if (retry.current) clearTimeout(retry.current);
    retry.current = null;
    try {
      while (key(latest.current) !== savedKey.current) {
        const sending = latest.current;
        setState("saving");
        const req = leaveRef.current?.(sending);
        if (req) supersede(req);
        await sendRef.current(sending);
        savedKey.current = key(sending);
      }
      tries.current = 0;
      setState("saved");
    } catch (e) {
      setState("error");
      if (!gone.current && worthRetrying(e)) retry.current = setTimeout(() => void flushRef.current(), retryDelay(tries.current++));
    } finally {
      inFlight.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    flushRef.current = flush;
    gone.current = false;
    const online = () => retry.current && void flush();
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      gone.current = true; // from here on, only the request sent as the page is left (below)
      if (retry.current) clearTimeout(retry.current);
    };
  }, [flush]);

  useEffect(() => {
    if (!enabled || key(value) === savedKey.current) return;
    const t = setTimeout(() => void flush(), delayMs);
    return () => clearTimeout(t);
  }, [value, enabled, delayMs, flush]);

  useEffect(() => {
    // Leaving (the tab hidden, or another page opened) sends what's still unsaved.
    const sendNow = (left: boolean) => {
      const req = leaveRef.current;
      if (!enabled || !req || key(latest.current) === savedKey.current) return;
      const r = req(latest.current);
      const before = savedKey.current;
      const sent = key(latest.current);
      savedKey.current = sent;
      if (left) {
        void sendAfterLeaving(r);
        return;
      }
      supersede(r);
      sendOnLeave(r).catch((e) => {
        // It didn't arrive: these words count as unsaved again (unless newer ones have been saved since).
        if (savedKey.current === sent) savedKey.current = before;
        setState("error");
        if (!gone.current && worthRetrying(e)) retry.current ??= setTimeout(() => void flushRef.current(), retryDelay(tries.current++));
      });
    };
    const hide = () => document.visibilityState === "hidden" && sendNow(false);
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      sendNow(true);
    };
  }, [enabled]);

  return { state, flush };
}

/** The one quiet line under an autosaved field. */
export function autosaveLine(state: AutosaveState): string {
  return state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state === "error" ? "Couldn't save yet. Keep writing; we'll try again." : "";
}
