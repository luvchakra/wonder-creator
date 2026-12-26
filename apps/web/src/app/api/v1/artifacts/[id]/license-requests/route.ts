import { listLicenseRequests, requestLicense } from "@wonder/creator-studio";
import { readJson, requireUuid, withApi } from "@/lib/api";
import { emailPeople } from "@/lib/people-mail";

/** The owner sees every request for the piece; anyone else only their own (RLS). */
export const GET = withApi<{ id: string }>(async ({ db }, { id }) => ({ requests: await listLicenseRequests(db, requireUuid(id, "Creation")) }));

/** Ask the owner for a license (proposed use + terms). */
export const POST = withApi<{ id: string }>(
  async ({ db, creatorId, req }, { id }) => {
    const creation = requireUuid(id, "Creation");
    const request = await requestLicense(db, creatorId, creation, await readJson(req));
    emailPeople({ to: [request.owner_creator_id], from: creatorId, kind: "invitations", subject: `licence:${creation}:${creatorId}`, did: "asked to license your Creation", open: "Read the request and answer it", path: `/creations/${creation}?tab=rights`, feature: "licensing_enabled" });
    return { request };
  },
  { rateLimit: 10 },
);
