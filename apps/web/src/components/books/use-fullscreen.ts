"use client";
import { useEffect, useState, type RefObject } from "react";

/**
 * True full screen for one element (docs/books.md › Reader). Where the browser has no Fullscreen API for pages
 * (iPhone Safari), `supported` is false and the caller's own immersive mode is the whole effect: nothing pretends.
 * Leaving the screen ends full screen.
 */
type WebkitDoc = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => Promise<void> | void };
type WebkitEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const current = () => {
  const d = document as WebkitDoc;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
};

export function useFullscreen(target: RefObject<HTMLElement | null>) {
  const [supported, setSupported] = useState(false);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const d = document as WebkitDoc;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what the browser can do is known only after hydration
    setSupported(Boolean(d.fullscreenEnabled ?? d.webkitFullscreenEnabled));
    const sync = () => setActive(Boolean(target.current && current() === target.current));
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    const el = target.current;
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
      if (el && current() === el) void exit();
    };
  }, [target]);

  const enter = async () => {
    const el = target.current as WebkitEl | null;
    if (!el || current() === el) return;
    try {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
      else await el.webkitRequestFullscreen?.();
    } catch {
      /* refused (no user gesture, or a policy): the immersive page still stands */
    }
  };

  return { supported, active, enter, exit };
}

async function exit() {
  const d = document as WebkitDoc;
  if (!current()) return;
  try {
    if (d.exitFullscreen) await d.exitFullscreen();
    else await d.webkitExitFullscreen?.();
  } catch {
    /* already gone */
  }
}
