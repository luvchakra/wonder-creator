import { readJson, requireUuid, withApi } from "@/lib/api";
import { fileReport } from "@/lib/moderation/service";

export const POST = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => {
  await fileReport(db, creatorId, "huddle", requireUuid(id, "Huddle"), await readJson(req));
  return { ok: true };
}, { rateLimit: 10 });
