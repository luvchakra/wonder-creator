import { readJson, requireUuid, withApi } from "@/lib/api";
import { feedbackStatusSchema, setFeedbackStatus } from "@/lib/feedback/service";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { serviceClient } from "@/lib/supabase/service";

/** PATCH — where a piece of feedback stands (platform administrators only; anyone else is told there's nothing here). */
export const PATCH = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => {
  await requirePlatformAdmin(db);
  const { status } = feedbackStatusSchema.parse(await readJson(req, 1_000));
  return { status: await setFeedbackStatus(serviceClient(), creatorId, requireUuid(id, "feedback"), status) };
});
