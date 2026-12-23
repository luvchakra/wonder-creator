import { audit, log } from "@wonder/core";
import { after } from "next/server";
import { readJson, withApi } from "@/lib/api";
import { track } from "@/lib/telemetry";
import { importVideoBook } from "@/lib/video-books/service";

/**
 * POST /api/v1/video-books/import `{book, cards}` — a new book from a saved one (docs/video-books.md › Saved books).
 * Returns the cards' ids in the order given; their files follow through `:id/media`. Nothing is written by CreativeMind.
 */
export const POST = withApi(
  async ({ db, creatorId, req }) => {
    const made = await importVideoBook(db, creatorId, await readJson(req, 2_500_000));
    track(db, "video_book_started", creatorId);
    after(() => audit(db, { action: "video_book.created", objectType: "video_book", objectId: made.book.id }).catch(() => log("warn", "video_books.audit_failed", {})));
    return Response.json(made, { status: 201 });
  },
  { feature: "video_books_enabled", rateLimit: 10 },
);
