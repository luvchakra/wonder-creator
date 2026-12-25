import { audit, log } from "@wonder/core";
import { after } from "next/server";
import { z } from "zod";
import { checkBudget, readJson, withApi } from "@/lib/api";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { freshPlatformEnv } from "@/lib/platform-connections";
import { sendTestEmail } from "@/lib/test-mail";

const body = z.object({ to: z.string().trim().max(254).pipe(z.email("Enter an email address, like you@example.com.")) });

/**
 * Sends one short test email from the saved mailbox (platform administrators only; anyone else is told there's nothing
 * here). A mailbox that refuses is an answer, not a failure of ours: it comes back as `sent: false` with what to fix.
 */
export const POST = withApi(
  async ({ db, creatorId, req }) => {
    await requirePlatformAdmin(db);
    const { to } = body.parse(await readJson(req, 1_000));
    await checkBudget(`test-email:${creatorId}`, 20);
    const result = await sendTestEmail(to, await freshPlatformEnv());
    // After the answer: the email has gone, so a missed audit entry must not read as "not sent".
    after(() =>
      audit(db, { action: "admin.test_email", objectType: "platform_connection", objectId: null, metadata: { sent: result.sent } }).catch(() => log("warn", "admin.test_email_audit_failed", {})),
    );
    return result;
  },
  { rateLimit: 5 },
);
