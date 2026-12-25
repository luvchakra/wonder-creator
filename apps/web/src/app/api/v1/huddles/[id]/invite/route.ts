import { inviteCreator } from "@wonder/creator-huddle";
import { z } from "zod";
import { readJson, requireUuid, withApi } from "@/lib/api";
import { emailHuddleInvite } from "@/lib/people-mail";

export const POST = withApi<{ id: string }>(async ({ db, creatorId: me, req }, { id }) => {
  const { creatorId } = z.object({ creatorId: z.string().uuid() }).parse(await readJson(req));
  const huddle = requireUuid(id, "Huddle");
  await inviteCreator(db, huddle, creatorId);
  emailHuddleInvite(me, huddle, [creatorId]);
  return { ok: true };
}, { rateLimit: 20 });
