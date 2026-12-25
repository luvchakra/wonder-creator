import { notFound } from "next/navigation";
import { PaletteScope } from "@/components/creative-palette";
import { Book } from "@/components/video-books/book";
import { flagOn } from "@/lib/features";
import { requireSession } from "@/lib/session";
import { videoBook, videoBookReadiness } from "@/lib/video-books/service";

export const metadata = { title: "Reference book" };

export default async function VideoBookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await flagOn("video_books_enabled")) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { db, creator } = await requireSession();
  const [book, connected] = await Promise.all([videoBook(db, id), videoBookReadiness(creator.id)]);
  if (!book) notFound();
  return (
    <>
      <PaletteScope context={{ page: "video-books" }} />
      <Book initial={book} connected={connected} />
    </>
  );
}
