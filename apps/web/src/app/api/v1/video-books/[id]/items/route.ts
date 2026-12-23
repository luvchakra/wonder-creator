import { readJson, requireUuid, withApi } from "@/lib/api";
import { addCard } from "@/lib/video-books/service";

/** POST /api/v1/video-books/:id/items `{section, name}` — a new card at the end of its section. */
export const POST = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => Response.json({ item: { id: await addCard(db, creatorId, requireUuid(id, "reference book"), await readJson(req, 4_000)) } }, { status: 201 }), { feature: "video_books_enabled" });
