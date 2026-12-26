import { DomainError } from "@wonder/core";
import { actOnLicenseRequest, getLicenseRequest, isConsequential, licenseTermsSchema, respondToLicenseRequest } from "@wonder/creator-studio";
import { z } from "zod";
import { readJson, requireUuid, withApi } from "@/lib/api";
import { emailPeople } from "@/lib/people-mail";
import { requireStepUp } from "@/lib/step-up";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), note: z.string().trim().max(1000).optional(), password: z.string().optional() }),
  z.object({ action: z.literal("decline"), note: z.string().trim().max(1000).optional() }),
  z.object({ action: z.literal("counter"), note: z.string().trim().max(1000).optional(), counter: licenseTermsSchema, password: z.string().optional() }),
  z.object({ action: z.literal("accept_counter") }),
  z.object({ action: z.literal("withdraw") }),
]);

type Answered = Awaited<ReturnType<typeof respondToLicenseRequest>>;
/** The other side hears of an answer: the requester of the owner's, the owner when their terms are accepted. */
function tell(r: Answered, from: string, did: string) {
  const owner = from === r.owner_creator_id;
  emailPeople({ to: [owner ? r.requester_creator_id : r.owner_creator_id], from, kind: "invitations", subject: `licence-answer:${r.id}:${r.status}`, did, open: "See the details", path: `/creations/${r.artifact_id}${owner ? "" : "?tab=rights"}`, feature: "licensing_enabled" });
  return { request: r };
}

/**
 * Owner: approve / decline / counter. Requester: accept a counter / withdraw.
 * Granting or offering consequential terms (commercial, paid, limited edition, exclusive) needs the
 * owner's password; CreatorBrain can never do any of this on its own.
 */
export const POST = withApi<{ id: string }>(async ({ db, userId, creatorId, req }, { id }) => {
  const requestId = requireUuid(id, "request");
  const b = body.parse(await readJson(req));
  if (b.action === "withdraw") return { request: await actOnLicenseRequest(db, requestId, b.action) };
  if (b.action === "accept_counter") return tell(await actOnLicenseRequest(db, requestId, b.action), creatorId, "accepted your license terms");
  const current = await getLicenseRequest(db, requestId);
  if (b.action === "approve" && current.consequential) await requireStepUp(db, userId, b.password, "approve this license");
  if (b.action === "counter") {
    if (isConsequential(b.counter)) await requireStepUp(db, userId, b.password, "offer these license terms");
    return tell(await respondToLicenseRequest(db, requestId, { decision: "counter", note: b.note, counter: b.counter }), creatorId, "answered your license request with different terms");
  }
  if (b.action !== "approve" && b.action !== "decline") throw new DomainError("validation", "Unknown action.");
  return tell(await respondToLicenseRequest(db, requestId, { decision: b.action, note: b.note }), creatorId, b.action === "approve" ? "approved your license request" : "declined your license request");
});
