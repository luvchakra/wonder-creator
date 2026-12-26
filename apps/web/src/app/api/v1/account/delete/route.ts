import { DomainError, log } from "@wonder/core";
import { checkSpaceChoices, handOverSpaces, sharedSpaces, spaceChoicesSchema } from "@wonder/creator-projects";
import { after } from "next/server";
import { z } from "zod";
import { handOverSpacePictures, removeAccountFiles, removeLateAccountFiles } from "@/lib/account-files";
import { mailAccountDeleted } from "@/lib/account-deleted-mail";
import { forgetCreatorId, readJson, withApi } from "@/lib/api";
import { requireStepUp } from "@/lib/step-up";
import { serviceClient } from "@/lib/supabase/service";

// An account with thousands of files takes a while to clear.
export const maxDuration = 300;

/**
 * Permanent account deletion with step-up authentication: the creator re-enters their password, or an emailed code.
 * Creative Rooms and Communities other people are in need a choice first (`spaces`): handed to one of them, or deleted.
 * Their stored files go first, then the auth user, which cascades to all creator-owned data; personal tenants are cleaned up.
 * The last thing sent to their address says it is done.
 */
export const POST = withApi(async ({ db, userId, req }) => {
  const { password, spaces } = z.object({ password: z.string().max(200).optional(), confirm: z.literal("DELETE"), spaces: spaceChoicesSchema.default([]) }).parse(await readJson(req));
  // Asked before the password or code, so neither is spent on a request that can't go ahead.
  checkSpaceChoices(await sharedSpaces(db), spaces);
  await requireStepUp(db, userId, password, "delete your account");
  const service = serviceClient();
  // Read while there is still an account to read it from.
  const email = (await db.auth.getUser()).data.user?.email;
  const creatorId = (await db.from("creators").select("id").eq("user_id", userId).single()).data!.id;
  // Checked again in the same step that moves them: someone may have joined or left since.
  await handOverSpaces(service, creatorId, spaces);
  try {
    await handOverSpacePictures(service, creatorId);
    // Before the account: once it's gone, nobody is left to try again.
    await removeAccountFiles(service, creatorId);
  } catch (e) {
    log("error", "account.files_not_removed", { reason: e instanceof Error ? e.message.slice(0, 80) : "unknown" });
    throw new DomainError("internal", "We couldn't delete all of your files, so your account is still here. Please try again.", { cause: e });
  }
  const del = await service.auth.admin.deleteUser(userId);
  if (del.error) throw new DomainError("internal", "We couldn't delete your account. Please contact support.");
  after(() => removeLateAccountFiles(service, creatorId));
  if (email) after(() => mailAccountDeleted(email));
  forgetCreatorId(userId);
  await db.auth.signOut();
  return { ok: true };
// Each deletion is at least two calls (asked for the password or code, then with it), plus a mistyped one or a new code.
}, { rateLimit: 8 });
