import { addCollaborator, removeCollaborator, updateCollaborator } from "@wonder/creator-studio";
import { z } from "zod";
import { readJson, requireUuid, withApi } from "@/lib/api";
import { emailPeople } from "@/lib/people-mail";

/** Add a collaborator ({ creatorId, role, access: comment | propose | edit }). The owner only. */
export const POST = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => {
  const creation = requireUuid(id, "Creation");
  const body = await readJson(req);
  await addCollaborator(db, creatorId, creation, body);
  emailPeople({ to: [(body as { creatorId: string }).creatorId], from: creatorId, kind: "invitations", subject: `collaborator:${creation}`, did: "added you to a Creation", open: "Open it", path: `/creations/${creation}/collaborate` });
  return { ok: true };
});

export const PATCH = withApi<{ id: string }>(async ({ db, creatorId, req }, { id }) => {
  await updateCollaborator(db, creatorId, requireUuid(id, "Creation"), await readJson(req));
  return { ok: true };
});

/** The owner removes a collaborator, or a collaborator leaves. What they wrote stays credited to them. */
export const DELETE = withApi<{ id: string }>(async ({ db, req }, { id }) => {
  await removeCollaborator(db, requireUuid(id, "Creation"), z.object({ creatorId: z.string().uuid() }).parse(await readJson(req)).creatorId);
  return { ok: true };
});
