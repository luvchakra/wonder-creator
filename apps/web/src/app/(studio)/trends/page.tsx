import { listTrendRuns } from "@wonder/creator-brain";
import { KIT, PageTitle } from "@wonder/ui";
import { requireSession } from "@/lib/session";
import { trendReadiness } from "@/lib/trends";
import { TrendsHome } from "./trends-home";

export const metadata = { title: "From what's trending" };

/** Trend Kit (docs/trend-kit.md): a topic in, three Reels and a YouTube video out, made the way the trending ones are. */
export default async function TrendsPage() {
  const { db } = await requireSession();
  const runs = await listTrendRuns(db, { limit: 20 });
  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle art={KIT.painted.coralLeaves} title="Make from what's trending" subtitle="Give a topic. We look at what's trending on YouTube and Instagram, learn how it's made, and write three Reels and a YouTube video in that style." />
      <TrendsHome runs={runs} connected={trendReadiness()} />
    </div>
  );
}
