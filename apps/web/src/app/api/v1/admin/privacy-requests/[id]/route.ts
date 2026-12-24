import { readJson, requireUuid, withApi } from "@/lib/api";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { answerPrivacyRequest, answerSchema } from "@/lib/privacy-requests/service";
import { serviceClient } from "@/lib/supabase/service";

/** PATCH — start or answer a privacy request (platform administrators only; anyone else is told there's nothing here). */
export const PATCH = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => {
  await requirePlatformAdmin(db);
  const answer = answerSchema.parse(await readJson(req, 40_000));
  return answerPrivacyRequest(serviceClient(), creatorId, requireUuid(id, "privacy request"), answer);
});
