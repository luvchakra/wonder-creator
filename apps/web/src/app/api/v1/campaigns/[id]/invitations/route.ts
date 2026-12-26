import { z } from "zod";
import { inviteToCampaign, withdrawInvite } from "@wonder/creator-projects";
import { readJson, withApi } from "@/lib/api";
import { emailPeople } from "@/lib/people-mail";

/** Invite a creator who's open to brand work (POST { handle | creatorId, note }), or withdraw an open invitation (DELETE ?creatorId). */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId, req }, { id }) => {
    const invited = await inviteToCampaign(db, id, await readJson(req));
    emailPeople({ to: [invited], from: creatorId, kind: "invitations", subject: `campaign:${id}`, did: "invited you to a campaign", open: "See the invitation", path: `/campaigns/${id}`, feature: "brand_work_enabled" });
    return { ok: true };
  },
  { rateLimit: 30 },
);
export const DELETE = withApi<{ id: string }>(async ({ db, req }, { id }) => {
  const creatorId = z.string().uuid().parse(req.nextUrl.searchParams.get("creatorId"));
  await withdrawInvite(db, id, creatorId);
  return { ok: true };
});
