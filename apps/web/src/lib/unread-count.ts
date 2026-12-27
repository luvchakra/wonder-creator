import { useSyncExternalStore } from "react";

/**
 * Unread messages, shared by the two buttons in the top bar. The bell's list already holds them, so one request answers for
 * both: `NotificationsButton` asks and tells, `MessagesButton` only shows.
 */
let unread = 0;
const listeners = new Set<() => void>();

export function setUnread(items: ReadonlyArray<{ count?: number }>): void {
  const next = items.reduce((n, i) => n + (i.count ?? 0), 0);
  if (next === unread) return;
  unread = next;
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useUnread = (): number => useSyncExternalStore(subscribe, () => unread, () => 0);
