import { z } from "zod";
import { auditAdmin } from "@/lib/admin-audit";
import { readJson, withApi } from "@/lib/api";
import { createInvite, removePilot, switchInvite } from "@/lib/pilot-invites";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { serviceClient } from "@/lib/supabase/service";

/** Invite links for pilot users (platform administrators only; docs/coming-soon.md › Pilot users). Each change is audited, without anyone's address. */
const create = z.object({
  name: z.string().trim().min(1, "Say who it’s for.").max(80, "That name is too long."),
  maxPeople: z.number().int("Use a whole number.").min(1, "At least 1 person.").max(10_000, "At most 10,000 people.").nullable(),
  endsAt: z.string().datetime({ offset: true, message: "Pick a date." }).refine((d) => new Date(d) > new Date(), "Pick a day that hasn’t passed.").nullable(),
});

export const POST = withApi(async ({ db, creatorId, req }) => {
  await requirePlatformAdmin(db);
  const service = serviceClient();
  const id = await createInvite(service, create.parse(await readJson(req, 2_000)));
  await auditAdmin(service, creatorId, "admin.invite_created", "pilot_invite", id, {});
  return { id };
});

export const PATCH = withApi(async ({ db, creatorId, req }) => {
  await requirePlatformAdmin(db);
  const { id, active } = z.object({ id: z.string().uuid(), active: z.boolean() }).parse(await readJson(req, 2_000));
  const service = serviceClient();
  await switchInvite(service, id, active);
  await auditAdmin(service, creatorId, "admin.invite_switched", "pilot_invite", id, { active });
  return { ok: true };
});

export const DELETE = withApi(async ({ db, creatorId, req }) => {
  await requirePlatformAdmin(db);
  const { email } = z.object({ email: z.string().min(3).max(200) }).parse(await readJson(req, 2_000));
  const service = serviceClient();
  await removePilot(service, email);
  await auditAdmin(service, creatorId, "admin.pilot_removed", "pilot_user", null, {});
  return { ok: true };
});
