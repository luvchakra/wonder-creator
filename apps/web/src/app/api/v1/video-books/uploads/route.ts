import { readJson, withApi } from "@/lib/api";
import { prepareMediaUpload } from "@/lib/video-books/service";

/** POST `{name, size}` — a signed, single-use upload URL, so a file goes browser → storage directly. Bringing in a saved book asks for many. */
export const POST = withApi(async ({ creatorId, req }) => ({ upload: await prepareMediaUpload(creatorId, await readJson(req, 4_000)) }), { feature: "video_books_enabled", rateLimit: 240 });
