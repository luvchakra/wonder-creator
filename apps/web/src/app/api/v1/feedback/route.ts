import { log } from "@wonder/core";
import { after } from "next/server";
import { checkBudget, readJson, withApi } from "@/lib/api";
import { flagOn, requireFeature } from "@/lib/features";
import { mailContactMessage } from "@/lib/contact-mail";
import { FEEDBACK_KIND } from "@/lib/feedback/options";
import { feedbackSchema, saveFeedback } from "@/lib/feedback/service";
import { ticketFor } from "@/lib/feedback/tickets";
import { platformEnv } from "@/lib/platform-connections";
import { serviceClient, serviceConfigured } from "@/lib/supabase/service";

/**
 * POST /api/v1/feedback — a creator's feedback on, or complaint about, Wonder Creator (docs/feedback.md). Saved first, as them; then the team
 * is emailed after the response when a mailbox is connected, exactly as for Contact, and it becomes a customer ticket. A retry with the same `clientId`
 * returns what was saved and mails nothing.
 */
export const POST = withApi(
  async ({ db, creatorId, req, requestId }) => {
    requireFeature(await flagOn("feedback_enabled"));
    const f = feedbackSchema.parse(await readJson(req, 40_000));
    await checkBudget(`feedback:${creatorId}`, 20);
    const { item, created } = await saveFeedback(db, creatorId, f);
    if (created && serviceConfigured()) {
      after(() => ticketFor(serviceClient(), item.id));
      const email = (await db.auth.getClaims()).data?.claims?.email;
      after(async () => {
        if (typeof email !== "string" || !email) return;
        const service = serviceClient();
        const { data: creator } = await service.from("creators").select("display_name").eq("id", creatorId).maybeSingle();
        const sent = await mailContactMessage(
          { id: "feedback", name: creator?.display_name || "A creator", email, topic: f.kind === "complaint" ? "Complaint" : `Feedback: ${FEEDBACK_KIND[f.kind].label}`, message: f.message, page: f.page ? `the Feedback / complaints page, coming from ${f.page}` : "the Feedback / complaints page", title: f.kind === "complaint" ? "Complaint from a creator" : "Feedback from a creator" },
          await platformEnv(),
        );
        if (!sent.sent) return;
        const done = await service.from("app_feedback").update({ notified_at: new Date().toISOString() }).eq("id", item.id).eq("creator_id", creatorId);
        if (done.error) log("warn", "feedback.notified_at_failed", { requestId });
      });
    }
    return { feedback: item };
  },
  { rateLimit: 20 },
);
