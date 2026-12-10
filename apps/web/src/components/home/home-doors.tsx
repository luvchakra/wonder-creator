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
  // A simple list of full-width rows (owner, 10 Dec 2026: "each item as horizontal item stretching across mobile
  // screen"): one surface, divided rows, each row one link.
  return (
    <nav aria-label="Your captures, Scrapbook, Books and Trending">
      <ul className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface/85 shadow-[var(--shadow-card)] backdrop-blur-[2px]">
        {DOORS.map((d) => (
          <li key={d.href}>
            <Link href={d.href} className="group flex min-h-[52px] items-center gap-3 px-3 py-2 hover:bg-surface focus-visible:bg-surface">
              <KitArt art={d.art} sizes="2rem" className="size-8 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-[16px] leading-snug text-ink">{d.title}</span>
                <span className="block truncate text-[12.5px] text-ink-muted">{d.hint}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
