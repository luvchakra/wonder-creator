import { listTrendRuns, trendScriptAsBook } from "@wonder/creator-brain";
import { KIT, PageTitle } from "@wonder/ui";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { VideoBooksHome } from "@/components/video-books/home";
import { flagOn } from "@/lib/features";
import { requireSession } from "@/lib/session";
import { trendReadiness } from "@/lib/trends";
import { listVideoBooks, videoBookReadiness } from "@/lib/video-books/service";

export const metadata = { title: "Teasers & videos" };

/**
 * Teasers & videos: one place with two ways to start (owner, 25 Dec 2026). From the creator's own story, which becomes a
 * reference book (docs/video-books.md), or from what's trending on a topic (docs/trend-kit.md). Everything made either
 * way is in one list. `?start=trending` opens that way (/trends leads there); `?script=<id>` fills the story in from a
 * script written from a topic.
 */
export default async function VideoBooksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await flagOn("video_books_enabled"))) notFound();
  const [{ db, creator }, { start, script }] = await Promise.all([requireSession(), searchParams]);
  const scriptId = typeof script === "string" && /^[0-9a-f-]{36}$/i.test(script) ? script : null;
  const [books, topics, writer, trends, fromScript] = await Promise.all([
    listVideoBooks(db),
    listTrendRuns(db, { limit: 50 }),
    videoBookReadiness(creator.id),
    trendReadiness(),
    scriptId ? trendScriptAsBook(db, scriptId) : null,
  ]);
  return (
    <div className="mx-auto max-w-5xl lg:max-w-none">
      <PaletteScope context={{ page: "video-books" }} />
      <BackLink home="/" homeLabel="Home" className="mb-1" />
      <PageTitle art={KIT.painted.coralLeaves} title="Teasers & videos" subtitle="Start from a story of your own, or from what’s trending." />
      <VideoBooksHome key={`${start}:${scriptId}`} books={books} topics={topics} writing={writer.writing} trends={trends} start={fromScript ? "story" : start === "trending" ? "trending" : null} fromScript={fromScript} />
    </div>
  );
}
