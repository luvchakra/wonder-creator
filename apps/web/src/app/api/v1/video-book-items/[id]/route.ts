import { readJson, requireUuid, withApi } from "@/lib/api";
import { deleteCard, moveCard, updateCard } from "@/lib/video-books/service";

/** PATCH /api/v1/video-book-items/:id — change a card's words, choice or master picture; `{move}` shifts it one place. */
export const PATCH = withApi<{ id: string }>(
  async ({ db, req }, { id }) => {
    const itemId = requireUuid(id, "card");
    const body = await readJson(req, 60_000);
    if (body && typeof body === "object" && "move" in body) await moveCard(db, itemId, body);
    else await updateCard(db, itemId, body);
    return { ok: true };
  },
  { feature: "video_books_enabled", rateLimit: 120 },
);

/** DELETE — the card and its files. */
export const DELETE = withApi<{ id: string }>(
  async ({ db, creatorId }, { id }) => {
    await deleteCard(db, creatorId, requireUuid(id, "card"));
    return { ok: true };
  },
  { feature: "video_books_enabled" },
);
