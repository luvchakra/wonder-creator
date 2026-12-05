import { readJson, withApi } from "@/lib/api";
import { getKindleSettings, saveKindleSettings } from "@/lib/books/service";

/** GET — your Kindle address, whether new books go there by themselves, and the address they are sent from. */
export const GET = withApi(async ({ db, creatorId }) => getKindleSettings(db, creatorId), { feature: "books_enabled" });

/** PUT `{email, autoSend?}` — set your Send to Kindle address (`email: null` forgets it). */
export const PUT = withApi(async ({ db, creatorId, req }) => saveKindleSettings(db, creatorId, await readJson(req, 2_000)), { feature: "books_enabled", rateLimit: 20 });
