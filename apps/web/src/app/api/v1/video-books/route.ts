import { audit, log } from "@wonder/core";
import { after } from "next/server";
import { checkBudget, readJson, withApi } from "@/lib/api";
import { track } from "@/lib/telemetry";
import { createVideoBook, startBookWrite, videoBookReadiness } from "@/lib/video-books/service";

export const maxDuration = 300;

/**
 * POST /api/v1/video-books — start a reference book for a teaser or video (docs/video-books.md). With a story, and
 * CreativeMind connected, its cards are written after the response; the page polls the book meanwhile.
 */
export const POST = withApi(
  async ({ db, creatorId, req }) => {
    const { id, hasStory } = await createVideoBook(db, creatorId, await readJson(req, 120_000));
    if (hasStory && (await videoBookReadiness(creatorId)).writing) {
      try {
        await checkBudget(`videobook:${creatorId}`, 10, 24 * 60 * 60_000);
        after(await startBookWrite(db, creatorId, id));
      } catch (e) {
        // The book is there either way; it can be written from its own page.
        log("warn", "video_books.start_failed", { error: e instanceof Error ? e.name : "unknown" });
      }
    }
    track(db, "video_book_started", creatorId);
    after(() => audit(db, { action: "video_book.created", objectType: "video_book", objectId: id }).catch(() => log("warn", "video_books.audit_failed", {})));
    return Response.json({ book: { id } }, { status: 201 });
  },
  { feature: "video_books_enabled", rateLimit: 20 },
);
