import { DomainError } from "@wonder/core";
import { withApi } from "@/lib/api";
import { setEmailPreferences, turnOffTokenValid } from "@/lib/people-mail";
import { isPeopleMailKind } from "@/lib/people-mail-options";
import { serviceClient } from "@/lib/supabase/service";

/**
 * Turns one kind of email off from a link in that email, signed in or not: the page at /email-off, or the Unsubscribe
 * button a mail app shows (RFC 8058). The signed link is the permission, and it can only ever turn that one switch off.
 */
export const POST = withApi(
  async ({ req }) => {
    const q = req.nextUrl.searchParams;
    const [creator, kind, token] = [q.get("c") ?? "", q.get("k"), q.get("t") ?? ""];
    if (!isPeopleMailKind(kind) || !turnOffTokenValid(creator, kind, token)) throw new DomainError("not_found", "This link doesn't work any more. You can turn these emails off in Settings, under Privacy & Security.");
    await setEmailPreferences(serviceClient(), creator, { [kind]: false });
    return { ok: true };
  },
  { public: true, rateLimit: 20 },
);
