import { trendRunView } from "@wonder/creator-brain";
import { notFound } from "next/navigation";
import { PaletteScope } from "@/components/creative-palette";
import { flagOn } from "@/lib/features";
import { requireSession } from "@/lib/session";
import { serviceClient } from "@/lib/supabase/service";
import { trendReadiness, trendWriter } from "@/lib/trends";
import { TrendRun } from "./trend-run";

export const metadata = { title: "Trending topic" };

export default async function TrendRunPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await flagOn("video_books_enabled"))) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { db, creator } = await requireSession();
  const [run, connected, writer] = await Promise.all([trendRunView(db, serviceClient(), id), trendReadiness(), trendWriter(creator.id)]);
  if (!run) notFound();
  return (
    <>
      <PaletteScope context={{ page: "video-books" }} />
      <TrendRun initial={run} connected={connected} writer={writer} />
    </>
  );
}
