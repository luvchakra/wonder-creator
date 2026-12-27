import { cn } from "@wonder/ui";
import Link from "@/components/link";
import { flagOn } from "@/lib/features";

/**
 * Explore's doors (Phase 03 §2): Ideas · People · Pulse · Huddles (owner, 4 Oct 2026: fewer Palette options — Huddles
 * moved here from the global Palette). Materials isn't a door of its own: it's a place in the Palette, and a chip once
 * you search. Pulse (the open space for conversations, asks
 * and people; key "community" in code) lives here rather than as a new permanent destination; the Palette's Explore opens
 * this set. "Community" now names the Orkut-style communities (docs/communities.md).
 */
const DOORS = [
  { key: "ideas", label: "Ideas", href: "/explore" },
  { key: "people", label: "People", href: "/people" },
  { key: "community", label: "Pulse", href: "/pulse" },
  { key: "huddles", label: "Huddles", href: "/huddles" },
] as const;

export async function ExploreNav({ current }: { current: (typeof DOORS)[number]["key"] }) {
  const pulse = await flagOn("community_enabled");
  return (
    <nav aria-label="Explore" className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      {DOORS.filter((d) => d.key !== "community" || pulse).map((d) => (
        <Link key={d.key} href={d.href} aria-current={current === d.key ? "page" : undefined} className="inline-flex min-h-11 shrink-0 items-center">
          <span className={cn("inline-flex h-8 items-center rounded-full px-3.5 text-[13.5px] font-medium", current === d.key ? "bg-ink text-white" : "text-ink-muted hover:bg-surface-muted hover:text-ink")}>{d.label}</span>
        </Link>
      ))}
    </nav>
  );
}
