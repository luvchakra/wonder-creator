"use client";
import type { BookStart, TrendRunSummary } from "@wonder/creator-brain";
import { lengthLabel, videoKind } from "@wonder/creator-studio/video-book";
import { KIT, KitArt, cn } from "@wonder/ui";
import Link from "@/components/link";
import { useState } from "react";
import { RUN_LABEL } from "@/lib/trend-labels";
import type { BookSummary } from "@/lib/video-books/types";
import { BringInBook } from "./bring-in-book";
import { NewBook } from "./new-book";
import { TrendSearch, type TrendsConnected } from "./trend-search";

const WASHES = [KIT.wash.washLavender, KIT.wash.washPeach, KIT.wash.washMint, KIT.wash.washRose] as const;

type Way = "story" | "trending";
const WAYS = [
  { key: "story", title: "From your story", hint: "Plan its characters, places and shots", art: KIT.iconChip.camera },
  { key: "trending", title: "From what’s trending", hint: "See what’s popular on a topic, free", art: KIT.iconChip.video },
] as const;

interface Entry {
  id: string;
  href: string;
  title: string;
  meta: string;
  cover: string | null;
  at: string;
}

/**
 * The two ways to start, then everything the creator has started either way, newest first. The first visit opens on the
 * story; after that, neither form is open until one is chosen.
 */
export function VideoBooksHome({ books, topics, writing, trends, start, fromScript }: { books: BookSummary[]; topics: TrendRunSummary[]; writing: boolean; trends: TrendsConnected; start: Way | null; fromScript: BookStart | null }) {
  const entries: Entry[] = [
    ...books.map((b) => ({ id: b.id, href: `/video-books/${b.id}`, title: b.title, meta: [videoKind(b.kind).label, lengthLabel(b.durationS), b.writing ? "Being written" : null].filter(Boolean).join(" · "), cover: b.cover, at: b.updatedAt })),
    ...topics.map((t) => ({ id: t.id, href: `/trends/${t.id}`, title: t.topic, meta: `Trending topic · ${RUN_LABEL[t.status]}`, cover: null, at: t.createdAt })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const [way, setWay] = useState<Way | null>(start ?? (entries.length ? null : "story"));

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="sr-only">How do you want to start?</legend>
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          {WAYS.map((w) => (
            <label key={w.key} className={cn("flex cursor-pointer flex-col gap-2 rounded-2xl border p-3 shadow-[var(--shadow-card)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent sm:flex-row sm:items-center sm:gap-3", way === w.key ? "border-accent bg-accent-soft" : "border-border-soft bg-surface hover:bg-accent-softer")}>
              <input type="radio" name="video-start" value={w.key} checked={way === w.key} onChange={() => setWay(w.key)} className="sr-only" />
              <KitArt art={w.art} sizes="2.25rem" className="size-9 shrink-0" />
              <span className="min-w-0">
                <span className={cn("block font-display text-[17px] leading-snug", way === w.key ? "text-accent-ink" : "text-ink")}>{w.title}</span>
                <span className="block text-[12.5px] leading-snug text-ink-muted">{w.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {way === "story" ? <NewBook writing={writing} initial={fromScript} onCancel={entries.length ? () => setWay(null) : undefined} /> : null}
      {way === "trending" ? <TrendSearch connected={trends} /> : null}
      {way === "trending" ? null : <BringInBook />}
      {entries.length ? (
        <ul aria-label="Your teasers and videos" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {entries.map((e, i) => (
            <li key={e.id}>
              <Link href={e.href} className="group block h-full overflow-hidden rounded-2xl border border-border-soft bg-surface shadow-[var(--shadow-card)]">
                <span className="relative block aspect-[2/1] overflow-hidden bg-surface-muted">
                  {e.cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={e.cover} alt="" width={640} height={320} loading={i < 4 ? "eager" : "lazy"} decoding="async" className="size-full object-cover" />
                  ) : (
                    <>
                      <KitArt art={WASHES[i % WASHES.length]!} className="absolute inset-0 size-full object-cover" />
                      <KitArt art={KIT.painted.coralLeaves} sizes="8rem" className="absolute -bottom-3 -right-2 h-[85%] w-auto opacity-90" />
                    </>
                  )}
                </span>
                <span className="block px-3 py-2.5">
                  <span className="line-clamp-2 font-display text-[16px] leading-snug text-ink group-hover:text-accent-ink sm:text-[18px]">{e.title}</span>
                  <span className="block text-[12.5px] text-ink-muted">{e.meta}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
