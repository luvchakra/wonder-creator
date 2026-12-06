"use client";
import { api } from "../client";
import { BOOK_MAX_BYTES } from "./formats";
import type { Book } from "./service";

/** A PDF above this isn't opened in the browser just to draw a cover; it gets a painted jacket instead. */
const COVER_FROM_PDF_UNDER = 30 * 1024 * 1024;

/**
 * Put one file on the shelf: straight to storage with a signed, single-use URL (request bodies are capped), then the
 * server reads it, checks what it is and files it. A PDF's first page goes along as its cover.
 */
export async function uploadBook(file: File): Promise<Book> {
  if (file.size > BOOK_MAX_BYTES) throw new Error(`“${file.name}” is over ${Math.round(BOOK_MAX_BYTES / 1024 / 1024)} MB, the most a Kindle address accepts.`);
  if (!file.size) throw new Error(`“${file.name}” is empty.`);
  const { uploads } = await api<{ uploads: Array<{ name: string; path: string; token: string }> }>("/api/v1/books/uploads", { method: "POST", json: { files: [{ name: file.name, size: file.size }] } });
  const u = uploads[0]!;
  // The storage client only here, loaded when a book is added (docs/performance.md).
  const { createClient } = await import("../supabase/client");
  const { error } = await createClient().storage.from("creator-media").uploadToSignedUrl(u.path, u.token, file, { contentType: file.type || "application/octet-stream" });
  if (error) throw new Error(`We couldn't upload “${file.name}”. Please try again.`);
  const fd = new FormData();
  fd.append("path", u.path);
  fd.append("name", file.name);
  if (/\.pdf$/i.test(file.name) && file.size <= COVER_FROM_PDF_UNDER) {
    const { pdfCover } = await import("./pdf");
    const cover = await pdfCover(file);
    if (cover) fd.append("cover", cover, "cover.jpg");
  }
  const { book } = await api<{ book: Book }>("/api/v1/books", { method: "POST", body: fd });
  return book;
}
