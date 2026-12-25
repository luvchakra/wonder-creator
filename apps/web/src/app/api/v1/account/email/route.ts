import { audit, DomainError } from "@wonder/core";
import { z } from "zod";
import { readJson, withApi } from "@/lib/api";
import { describeRequest } from "@/lib/device";
import { requireStepUp } from "@/lib/step-up";

/**
 * Ask for a new sign-in email: it's them first (step-up), then a link goes to the old address and to the new one, and
 * the change happens once both are confirmed (`/auth/confirm`). Audited, without either address.
 */
export const POST = withApi(async ({ db, userId, creatorId, req, requestId }) => {
  const body = z.object({ email: z.string().trim().toLowerCase().max(254), proof: z.string().max(200).optional() }).parse(await readJson(req));
  if (!z.email().safeParse(body.email).success) throw new DomainError("validation", "Enter a full email address, like name@example.com.");
  const { data } = await db.auth.getUser();
  if (data.user?.email === body.email) throw new DomainError("validation", "That's already your sign-in email.");
  await requireStepUp(db, userId, body.proof, "change your sign-in email");
  const { error } = await db.auth.updateUser({ email: body.email });
  if (error?.status === 429) throw new DomainError("rate_limited", "We've just sent you an email. Wait a minute, then try again.");
  if (error && error.status && error.status < 500) throw new DomainError("validation", "That address can't be used. Try another one.");
  if (error) throw new DomainError("provider_failed", "We couldn't send the links just now. Please try again in a few minutes.", { cause: error });
  await audit(db, { action: "auth.email_change_requested", objectType: "creator", objectId: creatorId, metadata: describeRequest(req), requestId }).catch(() => undefined);
  return { ok: true };
}, { rateLimit: 10 }); // each try is two requests: asking, then the proof
