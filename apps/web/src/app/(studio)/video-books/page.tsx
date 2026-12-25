import { KIT, PageTitle } from "@wonder/ui";
import { notFound } from "next/navigation";
import { PaletteScope } from "@/components/creative-palette";
import { VideoBooksHome } from "@/components/video-books/home";
import { flagOn } from "@/lib/features";
import { requireSession } from "@/lib/session";
import { listVideoBooks, videoBookReadiness } from "@/lib/video-books/service";
import { BackLink } from "@/components/back-link";

export const metadata = { title: "Teasers & videos" };

/** Teasers & videos (docs/video-books.md): a story and its characters in, a reference book to make the video from out. */
export default async function VideoBooksPage() {
  if (!(await flagOn("video_books_enabled"))) notFound();
  const { db, creator } = await requireSession();
  const [books, connected] = await Promise.all([listVideoBooks(db), videoBookReadiness(creator.id)]);
  return (
    <div className="mx-auto max-w-5xl lg:max-w-none">
      <PaletteScope context={{ page: "video-books" }} />
      <BackLink home="/" homeLabel="Home" className="mb-1" />
      <PageTitle art={KIT.painted.coralLeaves} title="Teasers & videos" subtitle="Tell the story and name your characters. You get a reference book to make it from: every character, place, prop, shot, voice and sound." />
      <VideoBooksHome books={books} writing={connected.writing} />
    </div>
  );
}
