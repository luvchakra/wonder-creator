import { trendRunView } from "@wonder/creator-brain";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import { serviceClient } from "@/lib/supabase/service";
import { trendReadiness, trendWriter } from "@/lib/trends";
import { TrendRun } from "./trend-run";

export const metadata = { title: "Trend run" };

export default async function TrendRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { db, creator } = await requireSession();
  const [run, connected, writer] = await Promise.all([trendRunView(db, serviceClient(), id), trendReadiness(), trendWriter(creator.id)]);
  if (!run) notFound();
  return <TrendRun initial={run} connected={connected} writer={writer} />;
}
