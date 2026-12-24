import { z } from "zod";
import { readJson, requireUuid, withApi } from "@/lib/api";
import { fileReport } from "@/lib/moderation/service";

/** Report a post or one of its replies for safety review. */
export const POST = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => {
  const body = (await readJson(req)) as Record<string, unknown>;
  const { replyId } = z.object({ replyId: z.string().uuid().optional() }).parse({ replyId: body.replyId ?? undefined });
  await fileReport(db, creatorId, replyId ? "scrapbook_reply" : "scrapbook_post", replyId ?? requireUuid(id, "post"), body);
  return { ok: true };
}, { rateLimit: 10 });
