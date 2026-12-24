import { withApi } from "@/lib/api";
import { raiseTestAlert } from "@/lib/app-errors/service";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { serviceClient } from "@/lib/supabase/service";

/** POST — raise a test alert (platform administrators only; anyone else is told there's nothing here). */
export const POST = withApi(
  async ({ db, creatorId, requestId }) => {
    await requirePlatformAdmin(db);
    await raiseTestAlert(serviceClient(), creatorId, requestId);
    return { ok: true };
  },
  { rateLimit: 3 },
);
