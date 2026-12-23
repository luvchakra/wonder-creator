"use client";
import { lengthLabel, videoKind } from "@wonder/creator-studio/video-book";
import { Button, KIT, KitArt } from "@wonder/ui";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { BookSummary } from "@/lib/video-books/types";
import { BringInBook } from "./bring-in-book";
import { NewBook } from "./new-book";

const WASHES = [KIT.wash.washLavender, KIT.wash.washPeach, KIT.wash.washMint, KIT.wash.washRose] as const;

/** The creator's reference books. The first visit opens on the form; after that, starting another is one button. */
export function VideoBooksHome({ books, writing }: { books: BookSummary[]; writing: boolean }) {
  const [starting, setStarting] = useState(books.length === 0);
  return (
    <div className="space-y-5">
      {starting ? (
        <NewBook writing={writing} onCancel={books.length ? () => setStarting(false) : undefined} />
      ) : (
        <Button onClick={() => setStarting(true)}>
          <Plus className="size-4" aria-hidden /> New teaser or video
        </Button>
      )}
      <BringInBook />
      {books.length ? (
        <ul aria-label="Your reference books" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((b, i) => (
            <li key={b.id}>
              <Link href={`/video-books/${b.id}`} className="group block overflow-hidden rounded-2xl border border-border-soft bg-surface shadow-[var(--shadow-card)]">
                <span className="relative block aspect-[2/1] overflow-hidden bg-surface-muted">
                  {b.cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={b.cover} alt="" width={640} height={320} loading={i < 3 ? "eager" : "lazy"} decoding="async" className="size-full object-cover" />
                  ) : (
                    <>
                      <KitArt art={WASHES[i % WASHES.length]!} className="absolute inset-0 size-full object-cover" />
                      <KitArt art={KIT.painted.coralLeaves} sizes="8rem" className="absolute -bottom-3 -right-2 h-[85%] w-auto opacity-90" />
                    </>
                  )}
                </span>
                <span className="block px-3 py-2.5">
                  <span className="block truncate font-display text-[18px] leading-snug text-ink group-hover:text-accent-ink">{b.title}</span>
                  <span className="block text-[12.5px] text-ink-muted">{[videoKind(b.kind).label, lengthLabel(b.durationS), b.writing ? "Being written" : null].filter(Boolean).join(" · ")}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
