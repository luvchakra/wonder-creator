import { DomainError } from "@wonder/core";
import { z } from "zod";
import { forgetCreatorId, readJson, withApi } from "@/lib/api";
import { removeAllSmallPictures } from "@/lib/small-pictures";
import { requirePassword } from "@/lib/step-up";
import { serviceClient } from "@/lib/supabase/service";

/**
 * Permanent account deletion with step-up authentication: the creator re-enters their password.
 * Deleting the auth user cascades to all creator-owned data; personal tenants are cleaned up.
 */
export const POST = withApi(async ({ db, userId, req }) => {
  const { password } = z.object({ password: z.string().min(1), confirm: z.literal("DELETE") }).parse(await readJson(req));
  await requirePassword(db, userId, password, "delete your account");
  const service = serviceClient();
  const creatorId = (await db.from("creators").select("id").eq("user_id", userId).single()).data!.id;
  const { data: files } = await service.from("storage_objects").select("bucket, path").eq("creator_id", creatorId);
  if (files?.length) await service.storage.from("creator-media").remove(files.map((f) => f.path));
  await removeAllSmallPictures(service, creatorId);
  const del = await service.auth.admin.deleteUser(userId);
  if (del.error) throw new DomainError("internal", "We couldn't delete your account. Please contact support.");
  forgetCreatorId(userId);
  await db.auth.signOut();
  return { ok: true };
}, { rateLimit: 3 });
