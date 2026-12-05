import { readJson, requireUuid, withApi } from "@/lib/api";
import { removeBook, updateBook } from "@/lib/books/service";

/** PATCH `{title?, author?, position?, progress?}` — rename one of your books, or keep your place in it. */
export const PATCH = withApi<{ id: string }>(async ({ db, req }, { id }) => (await updateBook(db, requireUuid(id, "book"), await readJson(req, 4_000)), { ok: true }), { feature: "books_enabled", rateLimit: 120 });

/** DELETE — take a book off your shelf (its file is deleted). */
export const DELETE = withApi<{ id: string }>(async ({ db, creatorId }, { id }) => (await removeBook(db, creatorId, requireUuid(id, "book")), { ok: true }), { feature: "books_enabled", rateLimit: 60 });
