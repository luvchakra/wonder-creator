import { after } from "next/server";
import { checkBudget, requireUuid, withApi } from "@/lib/api";
import { startPicture } from "@/lib/video-books/service";

export const maxDuration = 300;

/** POST /api/v1/video-book-items/:id/picture — make a picture from the card's prompt, after the response. Billed per picture. */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId }, { id }) => {
    await checkBudget(`imagegen:${creatorId}:standard`, 20);
    const { mediaId, run } = await startPicture(db, creatorId, requireUuid(id, "card"));
    after(run);
    return Response.json({ media: { id: mediaId } }, { status: 202 });
  },
  { feature: "video_books_enabled", rateLimit: 20 },
);
