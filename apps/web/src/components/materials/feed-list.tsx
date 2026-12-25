import { ArtifactCard, MaterialCard, MaterialWallCard } from "@/components/cards";
import { HoldToDelete } from "@/components/hold-to-delete";
import type { FeedEntry } from "@/lib/materials-feed";

export type FeedLook = "wall" | "grid";

/** One page of cards. Each page is its own list, so loading more never moves the cards already on screen. */
export function FeedList({ entries, look, label, lead, onDeleted }: { entries: FeedEntry[]; look: FeedLook; label?: string; lead?: React.ReactNode; onDeleted?: (key: string) => void }) {
  return (
    <ul
      aria-label={label}
      className={look === "wall" ? "columns-2 gap-3 sm:columns-3 lg:columns-4 [&>li]:mb-4 [&>li]:break-inside-avoid" : "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"}
    >
      {lead ? <li>{lead}</li> : null}
      {/* Press and hold a card to delete it (owner, 4 Oct 2026); a tap still opens it. */}
      {entries.map((e) => (
        <li key={e.key}>
          <HoldToDelete kind={e.kind} id={e.card.id} title={e.card.title ?? ""} onDeleted={onDeleted ? () => onDeleted(e.key) : undefined}>
            {e.kind === "creation" ? <ArtifactCard a={e.card} /> : look === "wall" ? <MaterialWallCard m={e.card} /> : <MaterialCard m={e.card} />}
          </HoldToDelete>
        </li>
      ))}
    </ul>
  );
}
