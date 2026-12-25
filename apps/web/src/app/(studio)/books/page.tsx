import { notFound } from "next/navigation";
import { Shelf } from "@/components/books/shelf";
import { PaletteScope } from "@/components/creative-palette";
import { continueReading, getKindleSettings, listBooks } from "@/lib/books/service";
import { flagOn } from "@/lib/features";
import { requireSession } from "@/lib/session";

export const metadata = { title: "Books" };

/** The creator's own shelf (docs/books.md): private, a catalogue of covers, each opening full screen in the reader. */
export default async function BooksPage() {
  if (!(await flagOn("books_enabled"))) notFound();
  const { db, creator } = await requireSession();
  // Everything needs only the viewer: one stage after the session.
  const [shelf, reading, kindle] = await Promise.all([listBooks(db, creator.id), continueReading(db, creator.id), getKindleSettings(db, creator.id)]);
  return (
    <>
      <PaletteScope context={{ page: "books" }} />
      <div className="mx-auto max-w-5xl lg:max-w-none">
        <Shelf initial={shelf.books} next={shelf.next} reading={reading} kindle={kindle} />
      </div>
    </>
  );
}
