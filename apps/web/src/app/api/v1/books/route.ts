import { DomainError } from "@wonder/core";
import { after } from "next/server";
import { withApi } from "@/lib/api";
import { addBook, claimKindleSend, deliverToKindle, getKindleSettings, listBooks } from "@/lib/books/service";
import { track } from "@/lib/telemetry";

// A book is read and checked here, and may then be emailed to a Kindle after the response.
export const maxDuration = 120;

/** GET /api/v1/books?before=<createdAt> — your shelf, newest first. */
export const GET = withApi(
  async ({ db, creatorId, req }) => {
    const before = req.nextUrl.searchParams.get("before");
    if (before && Number.isNaN(Date.parse(before))) throw new DomainError("validation", "That page of the shelf doesn't exist.");
    return listBooks(db, creatorId, before);
  },
  { feature: "books_enabled" },
);

/**
 * POST multipart `path` (an upload from /books/uploads), `name`, and optionally `cover` (a picture of the first page)
 * — put the uploaded file on your shelf. When a Kindle address is set and sending is automatic, it is emailed after
 * the response; the shelf shows how that went.
 */
export const POST = withApi(
  async ({ db, creatorId, req }) => {
    const form = await req.formData();
    const path = form.get("path");
    const name = form.get("name");
    const cover = form.get("cover");
    if (typeof path !== "string") throw new DomainError("validation", "Choose a book to add.");
    const book = await addBook(db, creatorId, { path, name: typeof name === "string" ? name : null, cover: cover instanceof File && cover.size > 0 ? new Uint8Array(await cover.arrayBuffer()) : null });
    track(db, "book_added", creatorId);
    const settings = await getKindleSettings(db, creatorId);
    const claim = settings.email && settings.autoSend ? await claimKindleSend(db, creatorId, book.id, { quiet: true }) : null;
    if (claim) {
      after(async () => {
        const ok = await deliverToKindle(creatorId, book.id, claim.to);
        track(db, "book_sent_to_kindle", creatorId, { ok });
      });
    }
    return Response.json({ book: claim ? { ...book, kindle: { ...book.kindle, status: "sending" } } : book }, { status: 201 });
  },
  { feature: "books_enabled", rateLimit: 60 },
);
