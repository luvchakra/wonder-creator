import { audit, DomainError } from "@wonder/core";
import { z } from "zod";
import { readJson, withApi } from "@/lib/api";
import { describeRequest } from "@/lib/device";
import { openedFromRecentLink, setPassword } from "@/lib/password";

/** A new password after following a reset link: having opened the link, in this session and within the hour, is the proof. Audited. */
export const POST = withApi(async ({ db, userId, creatorId, req, requestId }) => {
  const { next } = z.object({ next: z.string().min(1).max(200) }).parse(await readJson(req));
  const { data } = await db.auth.getClaims();
  if (!openedFromRecentLink(data?.claims?.amr)) throw new DomainError("forbidden", "This reset link has expired. Ask for a new one.");
  await setPassword(db, userId, next);
  await audit(db, { action: "auth.password_reset", objectType: "creator", objectId: creatorId, metadata: describeRequest(req), requestId }).catch(() => undefined);
  return { ok: true };
}, { rateLimit: 8 });
