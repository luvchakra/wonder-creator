import { DomainError } from "@wonder/core";
import { after } from "next/server";
import { withApi } from "@/lib/api";
import { authMailSchema, sendAuthMail, siteThatSigned } from "@/lib/auth-mail";

// A second try after a slow first one still fits.
export const maxDuration = 60;

/**
 * POST /api/v1/auth-email — a sign-up, password reset or email change message to write and send, asked for by Supabase Auth
 * through `app.send_auth_email` in the database. No session: the signature is the authentication. Nobody waits on the answer:
 * a failure is in App errors, and the person can ask for the email again.
 */
export const POST = withApi(
  async ({ req }) => {
    const body = await req.text();
    if (body.length > 64_000) throw new DomainError("payload_too_large", "That request is too large.");
    const site = siteThatSigned(req.headers, body);
    if (!site) throw new DomainError("security_rejected", "That request isn't signed.");
    const sending = sendAuthMail(authMailSchema.parse(JSON.parse(body)), site);
    // Finished even if the caller stops listening.
    after(() => sending.catch(() => false));
    const sent = await sending;
    if (!sent) throw new DomainError("internal", "The email couldn't be sent.");
    return {};
  },
  { public: true, rateLimit: 600 },
);
