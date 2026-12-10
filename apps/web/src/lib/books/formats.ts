/**
 * Books (docs/books.md): what a shelf takes and what Amazon's Send to Kindle address takes. Client-safe: names, sizes
 * and wording only. The server decides the real format from the file's bytes (`inspect.ts`), never from its name.
 */

export const BOOK_FORMATS = ["epub", "pdf", "docx", "rtf", "txt"] as const;
export type BookFormat = (typeof BOOK_FORMATS)[number];

export const FORMAT_LABEL: Record<BookFormat, string> = { epub: "EPUB", pdf: "PDF", docx: "Word", rtf: "RTF", txt: "Text" };
export const FORMAT_EXT: Record<BookFormat, string> = { epub: "epub", pdf: "pdf", docx: "docx", rtf: "rtf", txt: "txt" };
export const FORMAT_MIME: Record<BookFormat, string> = {
  epub: "application/epub+zip",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  rtf: "application/rtf",
  txt: "text/plain",
};
/** What the file picker offers (the server still checks the bytes). */
export const BOOK_ACCEPT = ".epub,.pdf,.docx,.rtf,.txt,application/epub+zip,application/pdf,application/rtf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** Formats that open in the reader here. An RTF is kept and sent to Kindle, and reads there. */
export const READABLE: readonly BookFormat[] = ["epub", "pdf", "docx", "txt"];

const MB = 1024 * 1024;
/** Amazon accepts up to 50 MB by email, so a shelf takes the same: every book on it can go to a Kindle. */
export const BOOK_MAX_BYTES = 50 * MB;
export const KINDLE_MAX_BYTES = 50 * MB;
export const BOOKS_PER_UPLOAD = 12;

/** Every format a shelf takes, in words, for the picker and drop zone. */
export const FORMATS_IN_WORDS = "EPUB, PDF, Word, RTF or text";

/**
 * Does the name look like a book this shelf takes? Only to spare an upload of something plainly not a book (a photo, a
 * zip) and to skip the clutter in a dropped folder; the server still decides from the bytes.
 */
export function looksLikeBook(name: string): boolean {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1]?.toLowerCase();
  return !!ext && (Object.values(FORMAT_EXT) as string[]).includes(ext);
}

/**
 * Sort what was dropped or picked into books to add and a word about the rest: plainly-not-book files are named, and
 * anything past the per-upload limit is left for another go.
 */
export function chooseBooks<F extends { name: string }>(files: F[], max = BOOKS_PER_UPLOAD): { books: F[]; problems: string[] } {
  const ok = files.filter((f) => looksLikeBook(f.name));
  const not = files.filter((f) => !looksLikeBook(f.name));
  const problems: string[] = [];
  if (not.length === 1) problems.push(`“${not[0]!.name}” isn't a book file. Add ${FORMATS_IN_WORDS} files.`);
  else if (not.length > 1) problems.push(`${not.length} files weren't book files and were left out. Add ${FORMATS_IN_WORDS} files.`);
  if (ok.length > max) problems.push(`Only the first ${max} books were added. Add the rest in another go.`);
  return { books: ok.slice(0, max), problems };
}

export const KINDLE_STATUSES = ["none", "sending", "sent", "failed"] as const;
export type KindleStatus = (typeof KINDLE_STATUSES)[number];
export const KINDLE_ERRORS = ["too_large", "not_connected", "no_address", "send_failed", "file_missing"] as const;
export type KindleError = (typeof KINDLE_ERRORS)[number];

/** A send that has said nothing for this long is taken as failed, so it can be sent again. */
export const SENDING_STALE_MS = 10 * 60 * 1000;

const KINDLE_ADDRESS = /^[a-z0-9._%+-]+@(free\.)?kindle\.(com|cn)$/;
/** A Send to Kindle address, tidied; null when it isn't one (they end in @kindle.com). */
export function kindleAddress(raw: string | null | undefined): string | null {
  const a = (raw ?? "").trim().toLowerCase();
  return a.length <= 254 && KINDLE_ADDRESS.test(a) ? a : null;
}

/** The mailbox limit, when the operator's mailbox takes less than Amazon does (`KINDLE_MAX_ATTACHMENT_MB`). */
export function kindleMaxBytes(env: Record<string, string | undefined> = {}): number {
  const mb = Number(env.KINDLE_MAX_ATTACHMENT_MB);
  return Number.isFinite(mb) && mb >= 1 && mb <= 50 ? Math.floor(mb * MB) : KINDLE_MAX_BYTES;
}

export const sizeLabel = (bytes: number) => (bytes >= MB ? `${(bytes / MB).toFixed(bytes >= 10 * MB ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** What the creator is told when a send didn't happen. */
export function kindleErrorMessage(code: KindleError | null, maxBytes = KINDLE_MAX_BYTES): string {
  switch (code) {
    case "too_large":
      return `Too large to email to Kindle (limit ${Math.round(maxBytes / MB)} MB).`;
    case "not_connected":
      return "Sending to Kindle isn't connected.";
    case "no_address":
      return "Add your Kindle address in Settings first.";
    case "file_missing":
      return "We couldn't find this book's file.";
    default:
      return "Couldn't send to your Kindle.";
  }
}

/** A sending state older than ten minutes never heard back: show it as failed. */
export function effectiveKindleStatus(status: KindleStatus, requestedAt: string | null, now = Date.now()): KindleStatus {
  if (status === "sending" && (!requestedAt || now - Date.parse(requestedAt) > SENDING_STALE_MS)) return "failed";
  return status;
}

/** A title from a file name: no extension, underscores and dashes as spaces. */
export function titleFromFilename(name: string | null | undefined): string {
  const base = (name ?? "").split(/[\\/]/).pop() ?? "";
  const t = base.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  // A file name is usually all lower case; a title at least starts with a capital.
  return (t ? t.charAt(0).toUpperCase() + t.slice(1) : "Untitled book").slice(0, 200);
}

/** A file name Amazon will show as the title: the book's title, safe for a mail header, with the right extension. */
export function attachmentName(title: string, format: BookFormat): string {
  const clean = title.replace(/[\u0000-\u001f\u007f"\\/:*?<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Book";
  return `${clean}.${FORMAT_EXT[format]}`;
}
