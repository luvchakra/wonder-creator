import { listTrendRuns } from "@wonder/creator-brain";
import { KIT, PageTitle } from "@wonder/ui";
import { notFound } from "next/navigation";
import { flagOn } from "@/lib/features";
import { requireSession } from "@/lib/session";
import { trendReadiness } from "@/lib/trends";
import { TrendsHome } from "./trends-home";
import { BackLink } from "@/components/back-link";

export const metadata = { title: "From what's trending" };

/** Trend Kit (docs/trend-kit.md): a free search for what is trending on a topic; scripts and videos are paid steps after it. */
export default async function TrendsPage() {
  if (!(await flagOn("trends_enabled"))) notFound();
  const { db } = await requireSession();
  const [runs, connected] = await Promise.all([listTrendRuns(db, { limit: 20 }), trendReadiness()]);
  return (
    <div className="mx-auto max-w-3xl lg:max-w-none">
      <BackLink home="/" homeLabel="Home" className="mb-1" />
      <PageTitle art={KIT.painted.coralLeaves} title="Make from what's trending" subtitle="See what’s trending on your topic for free. Then, if you like, have Reels and a YouTube video written the same way." />
      <TrendsHome runs={runs} connected={connected} />
    </div>
  );
}
