import { requireUuid, withApi } from "@/lib/api";
import { markFixed } from "@/lib/app-errors/service";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { serviceClient } from "@/lib/supabase/service";

/** PATCH — mark an app error fixed (platform administrators only; anyone else is told there's nothing here). */
export const PATCH = withApi<{ id: string }>(async ({ db, creatorId }, { id }) => {
  await requirePlatformAdmin(db);
  await markFixed(serviceClient(), creatorId, requireUuid(id, "error"));
  return { ok: true };
});
