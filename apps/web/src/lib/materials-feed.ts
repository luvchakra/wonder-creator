import "server-only";
import { listMaterials, MATERIAL_FILTERS, signedUrlsFor, type ListPlace, type MaterialFilter } from "@wonder/creator-library";
import { listArtifacts } from "@wonder/creator-studio";
import type { Db } from "@wonder/db";
import type { ArtifactCardData, MaterialCardData } from "@/components/cards";
import { coverUrls } from "./covers";
import { liveOf } from "./live-publications";
import { EMPTY_PLACE, encodePlace, takePage, type FeedPlace } from "./materials-page";

export const FEED_TABS = ["all", "ideas", "progress", "created", "shared"] as const;
export type FeedTab = (typeof FEED_TABS)[number];

/** Divides by 2, 3, 4 and 5, so every page of the card grid ends in a full row. */
export const FEED_PAGE = 60;

export type FeedEntry = { kind: "material"; key: string; card: MaterialCardData } | { kind: "creation"; key: string; card: ArtifactCardData };
export interface Feed {
  entries: FeedEntry[];
  /** Where the next page starts; null at the end. */
  next: string | null;
}

export const materialFilter = (type: string | null | undefined): MaterialFilter => ((MATERIAL_FILTERS as readonly string[]).includes(type ?? "") ? (type as MaterialFilter) : "all");

/** One page of Materials and Creations, newest first, starting after `place`. */
export async function loadFeed(db: Db, creatorId: string, opts: { tab: FeedTab; q?: string; filter?: MaterialFilter; place?: FeedPlace | null }): Promise<Feed> {
  let place = opts.place ?? EMPTY_PLACE;
  for (;;) {
    const page = await loadPage(db, creatorId, opts, place);
    // Shared keeps only some of the Creations it reads, so a page can come out empty while older ones are left.
    if (page.entries.length || !page.next) return { entries: page.entries, next: page.next && encodePlace(page.next) };
    place = page.next;
  }
}

async function loadPage(db: Db, creatorId: string, { tab, q, filter }: { tab: FeedTab; q?: string; filter?: MaterialFilter }, place: FeedPlace): Promise<{ entries: FeedEntry[]; next: FeedPlace | null }> {
  // One more than a page holds, to know whether anything is left.
  const limit = FEED_PAGE + 1;
  const after = (p: ListPlace | null) => ({ limit, after: p });
  const [materials, creations] = await Promise.all([
    tab === "all" || tab === "ideas" ? listMaterials(db, { filter: tab === "ideas" ? filter : "all", q, ...after(place.material) }) : [],
    tab === "ideas"
      ? []
      : listArtifacts(db, { creatorId, q, standing: tab === "progress" || tab === "created" ? tab : undefined, status: ["draft", "in_review", "final", "published"], ...after(place.creation) }),
  ]);
  const page = takePage(materials, creations, place, FEED_PAGE);
  const [previews, covers, live] = await Promise.all([
    signedUrlsFor(db, page.materials.map((m) => m.storage_object_id)),
    coverUrls(db, page.creations),
    liveOf(db, page.creations.map((a) => a.id)),
  ]);
  const entries = page.order.flatMap((x): FeedEntry[] => {
    if (x.kind === "material") {
      const m = x.row;
      // Only what a card shows: a Material can hold 200,000 characters.
      const card = { id: m.id, type: m.type, title: m.title, text_content: m.text_content?.slice(0, 600), created_at: m.created_at, metadata: m.metadata, processing_state: m.processing_state, source_url: m.source_url, previewUrl: (m.storage_object_id && previews[m.storage_object_id]) || null };
      return [{ kind: "material", key: `m${m.id}`, card }];
    }
    const a = x.row;
    if (tab === "shared" && a.privacy === "creator_private" && !live[a.id]) return [];
    return [{ kind: "creation", key: `a${a.id}`, card: { id: a.id, title: a.title, artifact_type: a.artifact_type, status: a.status, updated_at: a.updated_at, coverUrl: covers[a.id] ?? null, live: !!live[a.id] } }];
  });
  return { entries, next: page.next };
}
