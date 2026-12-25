import { DomainError } from "@wonder/core";
import { z } from "zod";
import { withApi } from "@/lib/api";
import { FEED_TABS, loadFeed, materialFilter } from "@/lib/materials-feed";
import { decodePlace } from "@/lib/materials-page";

const query = z.object({ tab: z.enum(FEED_TABS).default("all"), q: z.string().max(200).optional(), type: z.string().max(20).optional(), after: z.string().max(200).optional() });

/** GET /api/v1/materials/feed — the next page of the Materials page (Load more). `after` is the `next` of the page before. */
export const GET = withApi(async ({ db, creatorId, req }) => {
  const { tab, q, type, after } = query.parse(Object.fromEntries(req.nextUrl.searchParams));
  const place = after ? decodePlace(after) : null;
  if (after && !place) throw new DomainError("validation", "We lost your place in the list. Reload the page.");
  return loadFeed(db, creatorId, { tab, q, filter: materialFilter(type), place });
});
