import { readJson, requireUuid, withApi } from "@/lib/api";
import { deleteMedia, updateMedia } from "@/lib/video-books/service";

/** PATCH /api/v1/video-book-media/:id `{name?, notes?}` */
export const PATCH = withApi<{ id: string }>(
  async ({ db, creatorId, req }, { id }) => {
    await updateMedia(db, creatorId, requireUuid(id, "file"), await readJson(req, 8_000));
    return { ok: true };
  },
  { feature: "video_books_enabled" },
);

/** DELETE — the file itself, too. */
export const DELETE = withApi<{ id: string }>(
  async ({ db, creatorId }, { id }) => {
    await deleteMedia(db, creatorId, requireUuid(id, "file"));
    return { ok: true };
  },
  { feature: "video_books_enabled" },
);
