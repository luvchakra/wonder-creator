import { DomainError } from "@wonder/core";
import { z } from "zod";
import { checkBudget, readJson, withApi } from "@/lib/api";
import { takePlace } from "@/lib/pilot-invites";
import { clientIp } from "@/lib/request-ip";
import { serviceClient, serviceConfigured } from "@/lib/supabase/service";

const body = z.object({ token: z.string().max(100), email: z.string().trim().toLowerCase().email("Add a valid email address.").max(200, "That address is too long.") });

/**
 * Uses an invite link (docs/coming-soon.md › Pilot users): the auth server will let this address create an account. Open to
 * anyone with the link. It says nothing about whether the address has an account.
 */
export const POST = withApi(
  async ({ req }) => {
    const { token, email } = body.parse(await readJson(req, 2_000));
    if (!serviceConfigured()) throw new DomainError("provider_unavailable", "Invites can't be used right now. Please try again later.");
    await checkBudget(`invite:${clientIp(req)}`, 30);
    await takePlace(serviceClient(), token, email);
    return { ok: true };
  },
  { public: true, rateLimit: 10 },
);
