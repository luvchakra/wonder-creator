import { api, errorMessage } from "../client";
import type { BookMedia, VideoBook } from "./types";
import { uploadBookMedia } from "./upload";
import { openZip, type ZipEntry } from "./zip";

/**
 * A reference book as one file (docs/video-books.md › Saved books): `book.json` and its pictures, clips and cuts in a
 * .zip. Packed and unpacked on the device. Bringing one in makes a new book: the server checks every word and file as if
 * it had been typed and added by hand.
 */
export const SAVED_BOOK_FORMAT = "wonder-reference-book";

interface SavedFile {
  file: string;
  name: string;
  notes?: string;
  /** The picture to follow. */
  master?: boolean;
}
export interface SavedBook {
  format: typeof SAVED_BOOK_FORMAT;
  version: 1;
  book: Record<string, unknown>;
  /** `uses` holds places in this list. */
  cards: Array<Record<string, unknown> & { files: SavedFile[] }>;
  /** Oldest first. */
  cuts: SavedFile[];
}

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/wav": "wav", "audio/x-wav": "wav", "audio/ogg": "ogg", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
const LANES = 4;
const BOOK_JSON_MAX = 2_000_000;

const list = (v: unknown): SavedFile[] => (Array.isArray(v) ? v.filter((f): f is SavedFile => typeof f?.file === "string") : []);

async function readBook(entries: Map<string, ZipEntry>): Promise<SavedBook> {
  const entry = entries.get("book.json");
  const wrong = new Error("That file isn’t a saved reference book.");
  if (!entry || entry.size > BOOK_JSON_MAX) throw wrong;
  let raw: Partial<SavedBook>;
  try {
    raw = JSON.parse(await (await entry.read()).text()) as Partial<SavedBook>;
  } catch {
    throw wrong;
  }
  if (raw?.format !== SAVED_BOOK_FORMAT || !raw.book || !Array.isArray(raw.cards)) throw wrong;
  if (raw.version !== 1) throw new Error("That book was saved by a newer version. Refresh the page and try again.");
  return { format: raw.format, version: 1, book: raw.book, cards: raw.cards.map((c) => ({ ...c, files: list(c?.files) })), cuts: list(raw.cuts) };
}

/** Make a new book from a saved one. What couldn't be kept is returned by name; the book is there either way. */
export async function bringInBook(file: File, onProgress: (done: number, total: number) => void): Promise<{ id: string; skipped: string[] }> {
  const entries = await openZip(file);
  const saved = await readBook(entries);
  const cards = saved.cards.map(({ files: _files, ...words }) => words);
  const { book, cardIds } = await api<{ book: { id: string }; cardIds: string[] }>("/api/v1/video-books/import", { method: "POST", json: { book: saved.book, cards } });
  // Files on one card, and the cuts, go up in order; several cards go up side by side.
  const lanes = [{ itemId: null as string | null, files: saved.cuts }, ...saved.cards.map((c, i) => ({ itemId: cardIds[i] ?? null, files: c.files }))].filter((l) => l.files.length);
  const total = lanes.reduce((n, l) => n + l.files.length, 0);
  const skipped: string[] = [];
  let done = 0;
  onProgress(0, total);
  const keep = async (f: SavedFile, itemId: string | null) => {
    const entry = entries.get(f.file);
    if (!entry) throw new Error("missing");
    const ext = f.file.split(".").pop()?.toLowerCase() ?? "";
    const media = new File([await entry.read()], `${f.name || "file"}.${ext}`, { type: MIME[ext] ?? "" });
    await uploadBookMedia(book.id, media, itemId, { notes: f.notes, master: f.master });
  };
  await Promise.all(
    Array.from({ length: LANES }, async () => {
      for (let lane = lanes.shift(); lane; lane = lanes.shift()) {
        for (const f of lane.files) {
          try {
            await keep(f, lane.itemId).catch(() => keep(f, lane.itemId)); // one more try: a long upload meets a dropped connection
          } catch (e) {
            skipped.push(`${f.name || f.file}: ${errorMessage(e)}`);
          }
          onProgress(++done, total);
        }
      }
    }),
  );
  return { id: book.id, skipped };
}

/** The whole book as one .zip, made on the device. */
export async function saveBookCopy(book: VideoBook, onProgress: (done: number, total: number) => void): Promise<Blob> {
  const { Zip, ZipPassThrough, strToU8 } = await import("fflate");
  const parts: BlobPart[] = [];
  let failed: Error | null = null;
  const zip = new Zip((err, data) => {
    if (err) failed = err;
    else parts.push(data as Uint8Array<ArrayBuffer>);
  });
  const add = (name: string, bytes: Uint8Array) => {
    // Pictures and clips are already compressed.
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    entry.push(bytes, true);
  };
  const ready = (list: BookMedia[]) => list.filter((m) => m.status === "ready" && m.src);
  const total = book.items.reduce((n, i) => n + ready(i.media).length, 0) + ready(book.cuts).length;
  let n = 0;
  onProgress(0, total);
  const pack = async (m: BookMedia, master?: boolean): Promise<SavedFile> => {
    const res = await fetch(m.src!);
    if (!res.ok) throw new Error(`We couldn’t read “${m.name || "a file"}”. Please try again.`);
    const blob = await res.blob();
    const file = `files/${String(n + 1).padStart(4, "0")}.${EXT[blob.type.split(";")[0]!] ?? { image: "webp", audio: "m4a", video: "mp4" }[m.kind]}`;
    add(file, new Uint8Array(await blob.arrayBuffer()));
    onProgress(++n, total);
    return { file, name: m.name, ...(m.notes ? { notes: m.notes } : {}), ...(master ? { master } : {}) };
  };
  const place = new Map(book.items.map((i, at) => [i.id, at]));
  const cards: SavedBook["cards"] = [];
  for (const { id: _id, media, masterId, uses, ...words } of book.items) {
    const files: SavedFile[] = [];
    for (const m of ready(media)) files.push(await pack(m, m.id === masterId));
    cards.push({ ...words, uses: uses.flatMap((u) => place.get(u) ?? []), files });
  }
  const cuts: SavedFile[] = [];
  for (const m of ready([...book.cuts].reverse())) cuts.push(await pack(m));
  const { kind, title, story, look, lookNotes, language, durationS, aspect } = book;
  const saved: SavedBook = { format: SAVED_BOOK_FORMAT, version: 1, book: { kind, title, story, look, lookNotes, language, durationS, aspect }, cards, cuts };
  add("book.json", strToU8(JSON.stringify(saved)));
  zip.end();
  if (failed) throw failed;
  return new Blob(parts, { type: "application/zip" });
}
