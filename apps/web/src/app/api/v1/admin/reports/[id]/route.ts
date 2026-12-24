import { readJson, requireUuid, withApi } from "@/lib/api";
import { actOnReport, reportActionSchema } from "@/lib/moderation/service";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { serviceClient } from "@/lib/supabase/service";

/** PATCH — act on a report (platform administrators only; anyone else is told there's nothing here). */
export const PATCH = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => {
  await requirePlatformAdmin(db);
  const { action } = reportActionSchema.parse(await readJson(req, 1_000));
  await actOnReport(serviceClient(), creatorId, requireUuid(id, "report"), action);
  return { ok: true };
});
