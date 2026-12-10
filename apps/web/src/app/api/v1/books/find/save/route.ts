import { after } from "next/server";
import { z } from "zod";
import { readJson, withApi } from "@/lib/api";
import { saveFoundBook } from "@/lib/books/find-server";
import { kindleAfterAdd } from "@/lib/books/service";
import { track } from "@/lib/telemetry";

export const maxDuration = 120;

/**
 * POST `{ref, path?}` — put a found book on the shelf. `path` is the copy fetched to try it; without one it is fetched
 * now. Like any new book, it goes to the Kindle after the response when sending is automatic.
 */
export const POST = withApi(
  async ({ db, creatorId, req }) => {
    const input = z.object({ ref: z.string().max(120), path: z.string().max(300).nullish() }).parse(await readJson(req));
    const book = await saveFoundBook(db, creatorId, input);
    track(db, "book_added", creatorId);
    const { book: shown, deliver } = await kindleAfterAdd(db, creatorId, book);
    if (deliver) after(async () => track(db, "book_sent_to_kindle", creatorId, { ok: await deliver() }));
    return Response.json({ book: shown }, { status: 201 });
  },
  { feature: "books_enabled", rateLimit: 30 },
);
