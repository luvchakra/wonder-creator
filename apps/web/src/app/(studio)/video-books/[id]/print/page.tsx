import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { PaletteScope } from "@/components/creative-palette";
import { PrintBook } from "@/components/video-books/print-book";
import { PrintButton } from "@/components/video-books/print-button";
import { flagOn } from "@/lib/features";
import { requireSession } from "@/lib/session";
import { videoBook } from "@/lib/video-books/service";

export const metadata = { title: "Reference book" };

/** The finished reference book: everything laid out to read, print or save as a PDF. */
export default async function PrintVideoBookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await flagOn("video_books_enabled")) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { db } = await requireSession();
  const book = await videoBook(db, id);
  if (!book) notFound();
  return (
    <div className="mx-auto max-w-4xl">
      <style>{"@page { size: A4 portrait; margin: 12mm; }"}</style>
      <PaletteScope context={{ page: "video-books" }} />
      <div className="mb-3 flex items-center justify-between gap-2">
        <BackLink home={`/video-books/${id}`} homeLabel={book.title} />
        <PrintButton />
      </div>
      <PrintBook book={book} />
    </div>
  );
}
