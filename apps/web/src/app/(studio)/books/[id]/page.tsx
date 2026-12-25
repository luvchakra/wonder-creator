import { notFound, redirect } from "next/navigation";
import { Reader } from "@/components/books/reader";
import { READABLE } from "@/lib/books/formats";
import { bookForReading } from "@/lib/books/service";
import { flagOn } from "@/lib/features";
import { requireSession } from "@/lib/session";

export const metadata = { title: "Reading" };

/** One of the creator's own books, full screen (docs/books.md › Reader). RLS decides whether it exists for them. */
export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await flagOn("books_enabled"))) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { db } = await requireSession();
  const found = await bookForReading(db, id);
  if (!found) notFound();
  const { book, fileUrl } = found;
  // An RTF is kept for the Kindle; there is nothing to open here.
  if (!READABLE.includes(book.format)) redirect("/books");
  return <Reader id={book.id} title={book.title} author={book.author} format={book.format} fileUrl={fileUrl} version={String(book.sizeBytes)} position={book.position} progress={book.progress} />;
}
