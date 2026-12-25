"use client";
import { Button } from "@wonder/ui";
import { useCallback, useState } from "react";
import { api, errorMessage, lastWriteAt } from "@/lib/client";
import type { Feed, FeedEntry } from "@/lib/materials-feed";
import { FeedList, type FeedLook } from "./feed-list";

interface Loaded {
  pages: FeedEntry[][];
  next: string | null;
}
/** What was loaded this visit, by list and starting place, so Back from a card returns to the same long list. */
const kept = new Map<string, Loaded & { at: number }>();

/**
 * Everything after the first page of Materials, a page at a time. `query` is the list (tab, type, search); `after` is
 * where the first page ended. Give it a `key` of both: a different list or first page starts again.
 */
export function LoadMore({ query, after, look }: { query: string; after: string; look: FeedLook }) {
  const id = `${query}|${after}`;
  const [{ pages, next }, setLoaded] = useState<Loaded>(() => {
    const hit = kept.get(id);
    return hit && lastWriteAt() <= hit.at ? hit : { pages: [], next: after };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState("");

  const keep = useCallback(
    (l: Loaded) => {
      kept.clear();
      kept.set(id, { ...l, at: Date.now() });
      setLoaded(l);
    },
    [id],
  );

  async function more() {
    if (!next || busy) return;
    setBusy(true);
    setError(null);
    try {
      const p = new URLSearchParams(query);
      p.set("after", next);
      const feed = await api<Feed>(`/api/v1/materials/feed?${p}`);
      // Something edited meanwhile can move between pages: never show it twice.
      const seen = new Set(pages.flat().map((e) => e.key));
      const fresh = feed.entries.filter((e) => !seen.has(e.key));
      keep({ pages: [...pages, fresh], next: feed.next });
      setSaid(`${fresh.length} more shown.${feed.next ? "" : " That's everything."}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {pages.map((entries, i) =>
        entries.length ? (
          <div key={i} className={look === "grid" ? "mt-4" : undefined}>
            <FeedList entries={entries} look={look} label={`More, page ${i + 2}`} onDeleted={(key) => keep({ pages: pages.map((p) => p.filter((e) => e.key !== key)), next })} />
          </div>
        ) : null,
      )}
      {error ? (
        <p role="alert" className="mt-4 text-center text-sm text-danger">
          {error}
        </p>
      ) : null}
      {next ? (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" loading={busy} onClick={() => void more()}>
            Load more
          </Button>
        </div>
      ) : null}
      <p role="status" className="sr-only">
        {said}
      </p>
    </>
  );
}
