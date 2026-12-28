import { DomainError } from "@wonder/core";
import { z } from "zod";
import { checkBudget, readJson, withApi } from "@/lib/api";
import { canJoin } from "@/lib/doors";
import { doors } from "@/lib/doors-server";
import { clientIp } from "@/lib/request-ip";
import { serviceClient, serviceConfigured } from "@/lib/supabase/service";

const body = z.object({
  email: z.string().trim().toLowerCase().max(200, "That address is too long.").regex(/^[a-z0-9_][^\s@,;"<>]*@[^\s@,;"<>]+\.[^\s@,;"<>]+$/, "Add a valid email address."),
  // Honeypot: the form never shows it, so only a bot fills it in.
  company: z.string().max(500).optional(),
});

/**
 * Join the waitlist while sign-up says Coming soon (docs/coming-soon.md). Open to anyone. The answer is the same whether or
 * not the address was on the list already, so it tells nobody who is.
 */
export const POST = withApi(
  async ({ req }) => {
    const { email, company } = body.parse(await readJson(req, 2_000));
    if (company?.trim()) return { ok: true };
    if (!serviceConfigured()) throw new DomainError("provider_unavailable", "The waitlist isn't available right now. Please try again later.");
    if (canJoin(await doors())) throw new DomainError("conflict", "It's open now. You can create your account.");
    await checkBudget(`waitlist:${clientIp(req)}`, 10);
    const { error } = await serviceClient().from("waitlist").upsert({ email }, { onConflict: "email", ignoreDuplicates: true });
    if (error) throw new DomainError("internal", "We couldn't add you just now. Please try again in a minute.", { cause: error });
    return { ok: true };
  },
  { public: true, rateLimit: 5 },
);
