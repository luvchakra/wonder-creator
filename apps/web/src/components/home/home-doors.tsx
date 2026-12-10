import { KIT, KitArt } from "@wonder/ui";
import { ChevronRight } from "lucide-react";
import Link from "next/link";

/**
 * Doors under the greeting (owner, 21 Oct 2026: "only keep My Captures and My Scrapbook links"): what you caught and
 * what you wrote in the Scrapbook, each one tap away. Home no longer shows their contents, so it asks nothing for them.
 * Books and the reel generator (Trend Kit) joined them on 10 Dec 2026 (owner chose Home doors over Palette leaves), so
 * neither is only reachable from a Palette sub-menu.
 */
const DOORS = [
  { href: "/captures", title: "My captures", hint: "Notes and voice notes", art: KIT.iconChip.layers },
  { href: "/scrapbook", title: "My Scrapbook", hint: "Thoughts, written down", art: KIT.iconChip.pencil },
  { href: "/books", title: "Books", hint: "Your shelf and Kindle", art: KIT.iconChip.book },
  { href: "/trends", title: "Trending", hint: "Reels from a topic", art: KIT.iconChip.video },
] as const;

export function HomeDoors() {
  return (
    <nav aria-label="Your captures, Scrapbook, Books and Trending" className="grid grid-cols-2 gap-2.5">
      {DOORS.map((d) => (
        <Link
          key={d.href}
          href={d.href}
          className="group flex min-h-14 items-center gap-2 rounded-2xl border border-border-soft bg-surface/85 px-2.5 py-2 sm:gap-2.5 sm:px-3 shadow-[var(--shadow-card)] backdrop-blur-[2px] hover:bg-surface"
        >
          <KitArt art={d.art} sizes="2.25rem" className="size-8 shrink-0 sm:size-9" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-[15px] leading-snug sm:text-[16px] text-ink">{d.title}</span>
            <span className="block truncate text-[12px] text-ink-muted">{d.hint}</span>
          </span>
          <ChevronRight className="hidden size-4 shrink-0 text-ink-subtle sm:block transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
        </Link>
      ))}
    </nav>
  );
}
