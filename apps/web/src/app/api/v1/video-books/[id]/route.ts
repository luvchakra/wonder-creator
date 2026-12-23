import { audit, DomainError, log } from "@wonder/core";
import { after } from "next/server";
import { readJson, requireUuid, withApi } from "@/lib/api";
import { deleteVideoBook, updateVideoBook, videoBook } from "@/lib/video-books/service";

/** GET /api/v1/video-books/:id — the book and everything in it. Read-only (polled while something is being made). */
export const GET = withApi<{ id: string }>(
  async ({ db }, { id }) => {
    const book = await videoBook(db, requireUuid(id, "reference book"));
    if (!book) throw new DomainError("not_found", "We couldn't find that reference book.");
    return { book };
  },
  { feature: "video_books_enabled" },
);

/** PATCH — its title, story, look, language, length or shape. */
export const PATCH = withApi<{ id: string }>(
  async ({ db, req }, { id }) => {
    await updateVideoBook(db, requireUuid(id, "reference book"), await readJson(req, 120_000));
    return { ok: true };
  },
  { feature: "video_books_enabled" },
);

/** DELETE — the book, its cards and every file in it. */
export const DELETE = withApi<{ id: string }>(
  async ({ db, creatorId }, { id }) => {
    const bookId = requireUuid(id, "reference book");
    await deleteVideoBook(db, creatorId, bookId);
    after(() => audit(db, { action: "video_book.deleted", objectType: "video_book", objectId: bookId }).catch(() => log("warn", "video_books.audit_failed", {})));
    return { ok: true };
  },
  { feature: "video_books_enabled" },
);
