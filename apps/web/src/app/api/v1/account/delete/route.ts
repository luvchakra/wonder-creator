import { DomainError } from "@wonder/core";
import { checkSpaceChoices, handOverSpaces, sharedSpaces, spaceChoicesSchema } from "@wonder/creator-projects";
import { z } from "zod";
import { forgetCreatorId, readJson, withApi } from "@/lib/api";
import { removeAllSmallPictures } from "@/lib/small-pictures";
import { requireStepUp } from "@/lib/step-up";
import { serviceClient } from "@/lib/supabase/service";

/**
 * Permanent account deletion with step-up authentication: the creator re-enters their password, or an emailed code.
 * Creative Rooms and Communities other people are in need a choice first (`spaces`): handed to one of them, or deleted.
 * Deleting the auth user cascades to all creator-owned data; personal tenants are cleaned up.
 */
export const POST = withApi(async ({ db, userId, req }) => {
  const { password, spaces } = z.object({ password: z.string().max(200).optional(), confirm: z.literal("DELETE"), spaces: spaceChoicesSchema.default([]) }).parse(await readJson(req));
  // Asked before the password or code, so neither is spent on a request that can't go ahead.
  checkSpaceChoices(await sharedSpaces(db), spaces);
  await requireStepUp(db, userId, password, "delete your account");
  const service = serviceClient();
  const creatorId = (await db.from("creators").select("id").eq("user_id", userId).single()).data!.id;
  // Checked again in the same step that moves them: someone may have joined or left since.
  await handOverSpaces(service, creatorId, spaces);
  const { data: files } = await service.from("storage_objects").select("bucket, path").eq("creator_id", creatorId);
  if (files?.length) await service.storage.from("creator-media").remove(files.map((f) => f.path));
  await removeAllSmallPictures(service, creatorId);
  const del = await service.auth.admin.deleteUser(userId);
  if (del.error) throw new DomainError("internal", "We couldn't delete your account. Please contact support.");
  forgetCreatorId(userId);
  await db.auth.signOut();
  return { ok: true };
// Each deletion is at least two calls (asked for the password or code, then with it), plus a mistyped one or a new code.
}, { rateLimit: 8 });
