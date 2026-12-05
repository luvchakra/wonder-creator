import { readJson, withApi } from "@/lib/api";
import { prepareBookUploads } from "@/lib/books/service";

/** POST `{files: [{name, size}]}` — signed, single-use upload URLs so a book goes browser → storage directly. */
export const POST = withApi(async ({ creatorId, req }) => ({ uploads: await prepareBookUploads(creatorId, await readJson(req)) }), { feature: "books_enabled", rateLimit: 30 });
