import "server-only";
import { DomainError } from "@wonder/core";
import { sha256Hex } from "@wonder/core/server";
import { fileTypeFromBuffer } from "file-type";
import { unzipSync } from "fflate";
import { BOOK_MAX_BYTES, FORMAT_MIME, titleFromFilename, type BookFormat } from "./formats";

/**
 * What an uploaded book really is (docs/books.md). The format comes from the bytes, never the name or declared type;
 * the title, author and cover are read out of the file where it carries them. Everything in a book is untrusted: its
 * words are only ever returned as plain strings, and its cover is re-encoded before it is stored.
 */

export interface InspectedBook {
  format: BookFormat;
  mime: string;
  sha256: string;
  size: number;
  title: string;
  author: string | null;
  /** The cover picture's bytes as found in the file (EPUB only); re-encode before storing. */
  cover: Uint8Array | null;
}

const BY_MIME: Record<string, BookFormat> = {
  "application/epub+zip": "epub",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/rtf": "rtf",
  "text/rtf": "rtf",
};

/** No single entry of a book's archive is read past this (a zip can claim any size). */
const ENTRY_MAX = 24 * 1024 * 1024;

function looksLikeText(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, 8192);
  if (sample.includes(0)) return false;
  try {
    // A sample can end mid-character: `stream` lets the last one be incomplete.
    new TextDecoder("utf-8", { fatal: true }).decode(sample, { stream: true });
    return true;
  } catch {
    return false;
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** Text out of an XML node: tags dropped, entities decoded, one line, capped. */
export function xmlText(raw: string | undefined | null, max = 200): string {
  if (!raw) return "";
  // Tags go, again and again until none is left, so one split across another ("<scr<b>ipt>") can't come back together.
  // Read far enough for the longest answer: an archive entry can hold megabytes of "<" to make the search slow.
  let text = raw.slice(0, 20_000).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  for (let before = ""; before !== text; ) {
    before = text;
    text = text.replace(/<[^>]*>/g, "");
  }
  return text
    .replace(/[<>]/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
      const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 31 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
    })
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(1).find((v) => v !== undefined) ?? null;
/** What's inside the first `<name>…</name>`. Two steps, so a document of opening tags that never close is read once, not once per tag. */
function element(xml: string, name: string): string | null {
  const open = new RegExp(`<(?:[a-z0-9]+:)?${name}(?:\\s[^<>]*)?>`, "i").exec(xml);
  if (!open) return null;
  const rest = xml.slice(open.index + open[0].length);
  const close = new RegExp(`</(?:[a-z0-9]+:)?${name}>`, "i").exec(rest);
  return close ? rest.slice(0, close.index) : null;
}

function entries(bytes: Uint8Array, want: (name: string) => boolean): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes, { filter: (f) => want(f.name) && f.originalSize <= ENTRY_MAX });
  } catch {
    return {};
  }
}
const utf8 = (b: Uint8Array | undefined) => (b ? new TextDecoder("utf-8").decode(b) : "");

/** A path inside the archive, resolved against the file that names it; null when it would leave the archive. */
export function resolveIn(base: string, href: string): string | null {
  let h = href.split("#")[0] ?? "";
  try {
    h = decodeURIComponent(h);
  } catch {
    /* keep as written */
  }
  if (!h || /^[a-z][a-z0-9+.-]*:/i.test(h)) return null;
  const parts = h.startsWith("/") ? [] : base.split("/").slice(0, -1);
  for (const seg of h.split("/")) {
    if (seg === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

/** Title, author and cover from an EPUB's package document. */
export function readEpub(bytes: Uint8Array): { title: string; author: string | null; cover: Uint8Array | null; protected: boolean } {
  const first = entries(bytes, (n) => n === "META-INF/container.xml" || n === "META-INF/rights.xml");
  const isProtected = "META-INF/rights.xml" in first;
  const opfPath = attr(/<rootfile\s[^<>]*>/i.exec(utf8(first["META-INF/container.xml"]))?.[0] ?? "", "full-path");
  if (!opfPath) return { title: "", author: null, cover: null, protected: isProtected };
  const opf = utf8(entries(bytes, (n) => n === opfPath)[opfPath]);
  const title = xmlText(element(opf, "title"));
  const author = xmlText(element(opf, "creator")) || null;

  // The cover: EPUB 3 marks the item (`properties="cover-image"`); EPUB 2 names its id in a <meta name="cover">.
  const items = [...opf.matchAll(/<item\s[^<>]*>/gi)].map((m) => m[0]);
  const metaCover = [...opf.matchAll(/<meta\s[^<>]*>/gi)].map((m) => m[0]).find((t) => attr(t, "name")?.toLowerCase() === "cover");
  const coverId = metaCover ? attr(metaCover, "content") : null;
  const item =
    items.find((t) => (attr(t, "properties") ?? "").split(/\s+/).includes("cover-image")) ??
    (coverId ? items.find((t) => attr(t, "id") === coverId) : undefined) ??
    items.find((t) => /cover/i.test(attr(t, "id") ?? "") && (attr(t, "media-type") ?? "").startsWith("image/"));
  let cover: Uint8Array | null = null;
  if (item && (attr(item, "media-type") ?? "").startsWith("image/")) {
    const path = resolveIn(opfPath, attr(item, "href") ?? "");
    if (path) cover = entries(bytes, (n) => n === path)[path] ?? null;
  }
  return { title, author, cover, protected: isProtected };
}

/** Title and author from a Word document's core properties. */
export function readDocx(bytes: Uint8Array): { title: string; author: string | null } {
  const core = utf8(entries(bytes, (n) => n === "docProps/core.xml")["docProps/core.xml"]);
  return { title: xmlText(element(core, "title")), author: xmlText(element(core, "creator")) || null };
}

async function readPdf(bytes: Uint8Array): Promise<{ title: string; author: string | null }> {
  try {
    const { getDocumentProxy, getMeta } = await import("unpdf");
    // pdf.js takes ownership of the buffer it is given: hand it a copy, the original is stored afterwards.
    const doc = await getDocumentProxy(bytes.slice());
    try {
      const { info } = await getMeta(doc);
      const clean = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) : "");
      return { title: clean(info?.Title), author: clean(info?.Author) || null };
    } finally {
      await (doc as unknown as { destroy?: () => Promise<void> }).destroy?.();
    }
  } catch {
    return { title: "", author: null };
  }
}

/** Check an uploaded book and read what it says about itself. Throws a creator-readable DomainError on rejection. */
export async function inspectBook(bytes: Uint8Array, filename?: string | null): Promise<InspectedBook> {
  if (bytes.byteLength === 0) throw new DomainError("validation", "That file is empty.");
  if (bytes.byteLength > BOOK_MAX_BYTES) throw new DomainError("payload_too_large", `Books can be up to ${Math.round(BOOK_MAX_BYTES / 1024 / 1024)} MB, the most a Kindle address accepts.`);
  const detected = await fileTypeFromBuffer(bytes);
  let format: BookFormat | undefined = detected ? BY_MIME[detected.mime] : undefined;
  // An RTF or a text file has no reliable signature: RTF starts with its own marker, text is valid UTF-8 without NULs.
  if (!detected && looksLikeText(bytes)) format = new TextDecoder().decode(bytes.subarray(0, 5)) === "{\\rtf" ? "rtf" : "txt";
  if (!format) throw new DomainError("unsupported_media", "The shelf takes EPUB, PDF, Word (.docx), RTF and text files. Kindle's older MOBI and AZW files aren't accepted by Amazon any more.");

  let title = "";
  let author: string | null = null;
  let cover: Uint8Array | null = null;
  if (format === "epub") {
    const e = readEpub(bytes);
    if (e.protected) throw new DomainError("unsupported_media", "That book is copy-protected, so it can't be opened here or sent to a Kindle.");
    ({ title, author, cover } = e);
  } else if (format === "docx") ({ title, author } = readDocx(bytes));
  else if (format === "pdf") ({ title, author } = await readPdf(bytes));

  return { format, mime: FORMAT_MIME[format], sha256: sha256Hex(bytes), size: bytes.byteLength, title: title || titleFromFilename(filename), author, cover };
}
