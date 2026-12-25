"use client";
import { IconButton } from "@wonder/ui";
import { LayoutGrid, List } from "lucide-react";
import { useSyncExternalStore } from "react";

/**
 * List or grid on My captures (owner, 25 Dec 2026: "give grid display option"). A way of looking, not a setting: it is
 * remembered on this device and never leaves it. The list is what everyone starts with.
 */
export type CapturesView = "list" | "grid";
const KEY = "wc-captures-view";
const listeners = new Set<() => void>();
/** Holds the choice for this visit where the browser refuses storage. */
let chosen: CapturesView | null = null;

function read(): CapturesView {
  if (chosen) return chosen;
  try {
    chosen = localStorage.getItem(KEY) === "grid" ? "grid" : "list";
  } catch {
    chosen = "list";
  }
  return chosen;
}

function choose(v: CapturesView) {
  chosen = v;
  try {
    localStorage.setItem(KEY, v);
  } catch {
    // Storage refused: the choice lasts for this visit.
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

export const useCapturesView = () => useSyncExternalStore<CapturesView>(subscribe, read, () => "list");

/** One button that offers the other view. */
export function CapturesViewToggle({ className }: { className?: string }) {
  const grid = useCapturesView() === "grid";
  return (
    <IconButton label={grid ? "Show as a list" : "Show as a grid"} onClick={() => choose(grid ? "list" : "grid")} className={className}>
      {grid ? <List className="size-5" aria-hidden /> : <LayoutGrid className="size-5" aria-hidden />}
    </IconButton>
  );
}
