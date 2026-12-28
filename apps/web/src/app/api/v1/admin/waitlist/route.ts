import { DomainError } from "@wonder/core";
import { z } from "zod";
import { auditAdmin } from "@/lib/admin-audit";
import { readJson, withApi } from "@/lib/api";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { serviceClient } from "@/lib/supabase/service";
import { waitlistCsv } from "@/lib/waitlist";

/** The whole waitlist as a file (platform administrators only; docs/coming-soon.md). Audited: it is people's addresses. */
export const GET = withApi(async ({ db, creatorId }) => {
  await requirePlatformAdmin(db);
  const service = serviceClient();
  const csv = await waitlistCsv(service);
  await auditAdmin(service, creatorId, "admin.waitlist_downloaded", "waitlist", null, {});
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="waitlist.csv"', "cache-control": "no-store" } });
});

/** Takes one address off, when its owner asks. The audit entry doesn't repeat the address. */
export const DELETE = withApi(async ({ db, creatorId, req }) => {
  await requirePlatformAdmin(db);
  const { email } = z.object({ email: z.string().min(3).max(200) }).parse(await readJson(req, 2_000));
  const service = serviceClient();
  const { error } = await service.from("waitlist").delete().eq("email", email);
  if (error) throw new DomainError("internal", "It couldn't be removed. Please try again.", { cause: error });
  await auditAdmin(service, creatorId, "admin.waitlist_removed", "waitlist", null, {});
  return { ok: true };
});
