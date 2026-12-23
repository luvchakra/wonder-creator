import { readJson, requireUuid, withApi } from "@/lib/api";
import { addMedia } from "@/lib/video-books/service";

// The file is read and checked here.
export const maxDuration = 120;

/** POST /api/v1/video-books/:id/media `{path, name, itemId?, notes?, master?}` — keep an uploaded file on a card, or as a cut of the video. */
export const POST = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => Response.json({ media: { id: await addMedia(db, creatorId, requireUuid(id, "reference book"), await readJson(req, 8_000)) } }, { status: 201 }), { feature: "video_books_enabled", rateLimit: 240 });
