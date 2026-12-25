import { DomainError } from "@wonder/core";
import { requireUuid, withApi } from "@/lib/api";
import { bookDownload } from "@/lib/books/service";

/**
 * GET — a ten-minute link that downloads one of your books under its title, so you can hand it to Amazon yourself
 * (the Kindle app from the share menu, or Amazon's Send to Kindle page). Nothing is emailed.
 */
export const GET = withApi<{ id: string }>(
  async ({ db }, { id }) => {
    const file = await bookDownload(db, requireUuid(id, "book"));
    if (!file) throw new DomainError("not_found", "We couldn't find that book.");
    return file;
  },
  { feature: "books_enabled", rateLimit: 60 },
);
