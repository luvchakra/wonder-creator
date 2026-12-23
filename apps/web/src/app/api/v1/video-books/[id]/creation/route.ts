import { requireUuid, withApi } from "@/lib/api";
import { creationFromBook } from "@/lib/video-books/service";

/** POST /api/v1/video-books/:id/creation — a Video Creation whose storyboard is the book's shots. */
export const POST = withApi<{ id: string }>(async ({ db, creatorId }, { id }) => Response.json({ artifact: await creationFromBook(db, creatorId, requireUuid(id, "reference book")) }, { status: 201 }), { feature: "video_books_enabled", rateLimit: 10, reindex: true });
