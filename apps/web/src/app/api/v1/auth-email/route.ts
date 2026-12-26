import { DomainError } from "@wonder/core";
import { after } from "next/server";
import { withApi } from "@/lib/api";
import { authMailSchema, sendAuthMail, siteThatSigned } from "@/lib/auth-mail";

// A second try after a slow first one still fits.
export const maxDuration = 60;

/**
 * How long to wait for bad news. Supabase gives up after 5 seconds and refuses the sign-up or reset; waking this function has
 * taken 2.6 of them, and the mailbox takes 3 or more. So the email itself goes on in the background.
 */
const ANSWER_MS = 500;

/**
 * POST /api/v1/auth-email — Supabase Auth's Send Email Hook: a sign-up, password reset or email change message to write and
 * send. No session: the signature is the authentication. A failure known in time is passed on, so the person is told; one
 * that comes later is in App errors, and they can ask for the email again.
 */
export const POST = withApi(
  async ({ req }) => {
    const body = await req.text();
    if (body.length > 64_000) throw new DomainError("payload_too_large", "That request is too large.");
    const site = siteThatSigned(req.headers, body);
    if (!site) throw new DomainError("security_rejected", "That request isn't signed.");
    const sending = sendAuthMail(authMailSchema.parse(JSON.parse(body)), site);
    after(() => sending.catch(() => false));
    const sent = await Promise.race([sending, new Promise<"slow">((done) => setTimeout(() => done("slow"), ANSWER_MS))]);
    if (!sent) throw new DomainError("internal", "The email couldn't be sent.");
    return {};
  },
  { public: true, rateLimit: 600 },
);
