import { notFound } from "next/navigation";
import { KIT, PageTitle } from "@wonder/ui";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { FeedbackView } from "@/components/feedback/feedback-view";
import { flagOn } from "@/lib/features";
import { FEEDBACK_NAME, feedbackPage } from "@/lib/feedback/options";
import { myFeedback } from "@/lib/feedback/service";
import { requireSession } from "@/lib/session";

export const metadata = { title: FEEDBACK_NAME };

/** A creator's feedback on Wonder Creator itself, and what they've sent before (docs/feedback.md). */
export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const { db, creator } = await requireSession();
  if (!(await flagOn("feedback_enabled"))) notFound();
  const [{ from }, sent] = await Promise.all([searchParams, myFeedback(db, creator.id)]);
  return (
    <>
      <PaletteScope context={{ page: "settings", strip: { label: FEEDBACK_NAME } }} />
      <div className="mx-auto max-w-2xl lg:max-w-none">
        <BackLink home="/" homeLabel="Home" />
        <PageTitle art={KIT.painted.blossomSprig} title={FEEDBACK_NAME} subtitle="Tell us what works, what doesn’t, what you wish were here, or what we should put right." />
        <FeedbackView page={feedbackPage(from)} initial={sent} />
      </div>
    </>
  );
}
