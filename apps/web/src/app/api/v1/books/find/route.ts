import { DomainError } from "@wonder/core";
import { z } from "zod";
import { readJson, withApi } from "@/lib/api";
import { providerFor } from "@/lib/brain";
import { cleanQuery } from "@/lib/books/find";
import { discardFoundBook, findBooks, openFoundBook } from "@/lib/books/find-server";

// Downloading a book from a library can take a while (a scan can be tens of megabytes).
export const maxDuration = 120;

/** GET /api/v1/books/find?q= — free, legal copies of what the creator asked for (docs/books.md › Find a free book). */
export const GET = withApi(
  async ({ creatorId, req }) => {
    const q = cleanQuery(req.nextUrl.searchParams.get("q"));
    if (!q) throw new DomainError("validation", "Type a title, an author or what you'd like to read.");
    return findBooks((await providerFor(creatorId)).provider, q);
  },
  { feature: "books_enabled", rateLimit: 30 },
);

/** POST `{ref}` — fetch a found book to try in the reader. Nothing is on the shelf until it is saved. */
export const POST = withApi(
  async ({ creatorId, req }) => {
    const { ref } = z.object({ ref: z.string().max(120) }).parse(await readJson(req));
    return openFoundBook(creatorId, ref);
  },
  { feature: "books_enabled", rateLimit: 20 },
);

/** DELETE `{path}` — a found book that was tried and not kept. */
export const DELETE = withApi(
  async ({ creatorId, req }) => {
    const { path } = z.object({ path: z.string().max(300) }).parse(await readJson(req));
    await discardFoundBook(creatorId, path);
    return { ok: true };
  },
  { feature: "books_enabled", rateLimit: 60 },
);
