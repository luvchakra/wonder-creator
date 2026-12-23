import { after } from "next/server";
import { checkBudget, requireUuid, withApi } from "@/lib/api";
import { startBookWrite } from "@/lib/video-books/service";

export const maxDuration = 300;

/** POST /api/v1/video-books/:id/write — fill the empty sections from the story, after the response. Costs a model call. */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId }, { id }) => {
    await checkBudget(`videobook:${creatorId}`, 10, 24 * 60 * 60_000);
    after(await startBookWrite(db, creatorId, requireUuid(id, "reference book")));
    return { ok: true };
  },
  { feature: "video_books_enabled", rateLimit: 10 },
);
