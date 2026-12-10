/**
 * Find a free book (docs/books.md › Find a free book): the parts that need no network, shared by the server and the
 * search sheet. Only two sources are ever searched or downloaded from, and the addresses are built here from a
 * catalogue id, never taken from a browser or a model: Project Gutenberg, and Internet Archive scans that Open
 * Library lists as public domain. Everything a catalogue says is external material: parsed into plain, capped
 * strings and never rendered as markup.
 */

export const FIND_SOURCES = {
  gutenberg: { name: "Project Gutenberg", short: "Gutenberg" },
  ol: { name: "Internet Archive", short: "Internet Archive" },
} as const;
export type FindSource = keyof typeof FIND_SOURCES;

/** In words, for the sheet and for "nothing legal found". */
export const SOURCES_IN_WORDS = "Project Gutenberg and the Internet Archive’s public-domain collection";

export interface FoundBook {
  /** `gutenberg:<number>` or `ol:<Open Library work id>`. */
  ref: string;
  source: FindSource;
  title: string;
  author: string | null;
  year: number | null;
  language: string | null;
  cover: string | null;
  /** The book's own page at its source. */
  page: string;
  /** The format it arrives in. */
  format: "epub" | "pdf";
  /** Why it fits the ask, in a few words, when CreativeMind ordered the results. */
  why: string | null;
}

export interface FindResult {
  query: string;
  understood: string | null;
  /** Whether CreativeMind read the ask and ordered the results (false: plain catalogue search). */
  ai: boolean;
  results: FoundBook[];
  /** A source that couldn't be reached this time, in words. */
  unreachable: string[];
}

export const FIND_QUERY_MAX = 200;
export const FIND_RESULTS_MAX = 10;

const GUTENBERG_ID = /^\d{1,7}$/;
const OL_WORK = /^OL\d{1,10}W$/;
const IA_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** A result's ref, checked: only the two shapes this app builds, nothing else. */
export function parseRef(raw: unknown): { source: "gutenberg"; id: string } | { source: "ol"; id: string } | null {
  if (typeof raw !== "string") return null;
  const m = /^(gutenberg|ol):(.+)$/.exec(raw.trim());
  if (!m) return null;
  if (m[1] === "gutenberg" && GUTENBERG_ID.test(m[2]!)) return { source: "gutenberg", id: m[2]! };
  if (m[1] === "ol" && OL_WORK.test(m[2]!)) return { source: "ol", id: m[2]! };
  return null;
}

export const isIaIdentifier = (id: unknown): id is string => typeof id === "string" && IA_ID.test(id);

/** What the creator typed, tidied for a search; null when there's nothing to look for. */
export function cleanQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const q = raw
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, FIND_QUERY_MAX);
  return q.length >= 2 ? q : null;
}

/** Words that say "a file" rather than which book: they only get in a catalogue's way. */
export function catalogueWords(q: string): string {
  const out = q
    .replace(/\b(free|download|downloads|pdf|epub|ebook|e-book|book|books|online|read|full|text|copy)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return out || q;
}

// --- Catalogue parsing ---------------------------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? all;
  });
/** Plain text, one line, capped: tags dropped, entities decoded. */
export const plain = (s: unknown, max = 200): string =>
  typeof s === "string"
    ? decode(s.replace(/<[^>]*>/g, " "))
        .replace(/[<>]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : "";

export const gutenbergCover = (id: string) => `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg`;
export const gutenbergFile = (id: string) => `https://www.gutenberg.org/ebooks/${id}.epub3.images`;
export const gutenbergPage = (id: string) => `https://www.gutenberg.org/ebooks/${id}`;

/** Books in a Project Gutenberg OPDS search feed (`/ebooks/search.opds/?query=`). Navigation entries are skipped. */
export function parseGutenbergSearch(xml: string, limit = 8): FoundBook[] {
  const out: FoundBook[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1]!;
    const id = /<id>https?:\/\/www\.gutenberg\.org\/ebooks\/(\d{1,7})\.opds<\/id>/.exec(e)?.[1];
    if (!id) continue;
    const title = plain(/<title>([\s\S]*?)<\/title>/.exec(e)?.[1], 200);
    if (!title) continue;
    // With no author, the feed puts the download count there instead.
    const said = plain(/<content type="text">([\s\S]*?)<\/content>/.exec(e)?.[1], 120);
    const author = said && !/^[\d,.]+ downloads?$/i.test(said) ? said : null;
    out.push({ ref: `gutenberg:${id}`, source: "gutenberg", title, author, year: null, language: null, cover: gutenbergCover(id), page: gutenbergPage(id), format: "epub", why: null });
    if (out.length >= limit) break;
  }
  return out;
}

/** "Wenley, Robert Mark" → "Robert Mark Wenley"; anything else ("Marcus Aurelius, Emperor of Rome") as given. */
export function personName(name: string): string {
  const m = /^([^,]+), ([^,]+)$/.exec(name);
  return m && !/\b(of|the|de|von|van|sister|saint|st)\b/i.test(m[2]!) && !/\d/.test(name) ? `${m[2]} ${m[1]}` : name;
}

export const OL_FIELDS = "key,title,author_name,ia,cover_i,first_publish_year,language,ebook_access";

const LANGUAGES: Record<string, string> = { eng: "English", fre: "French", ger: "German", spa: "Spanish", ita: "Italian", lat: "Latin", grc: "Greek", hin: "Hindi", san: "Sanskrit", por: "Portuguese", rus: "Russian", dut: "Dutch", urd: "Urdu", ben: "Bengali", tam: "Tamil" };

export interface OlDoc {
  workId: string;
  title: string;
  author: string | null;
  year: number | null;
  language: string | null;
  coverId: number | null;
  ia: string[];
}

/** One Open Library search doc, only if it is public domain with Internet Archive scans. */
export function olDoc(raw: unknown): OlDoc | null {
  const d = raw as Record<string, unknown> | null;
  if (!d || d.ebook_access !== "public") return null;
  const workId = typeof d.key === "string" ? /^\/works\/(OL\d{1,10}W)$/.exec(d.key)?.[1] : null;
  const ia = Array.isArray(d.ia) ? d.ia.filter(isIaIdentifier).slice(0, 6) : [];
  const title = plain(d.title, 200);
  if (!workId || !ia.length || !title) return null;
  const authors = Array.isArray(d.author_name) ? d.author_name.map((a) => personName(plain(a, 80))).filter(Boolean) : [];
  const langs = Array.isArray(d.language) ? d.language.filter((l): l is string => typeof l === "string") : [];
  const lang = langs.includes("eng") ? "eng" : langs[0];
  return {
    workId,
    title,
    author: authors.slice(0, 2).join(", ") || null,
    year: typeof d.first_publish_year === "number" && d.first_publish_year > 0 && d.first_publish_year < 3000 ? d.first_publish_year : null,
    language: lang ? (LANGUAGES[lang] ?? null) : null,
    coverId: typeof d.cover_i === "number" && d.cover_i > 0 ? d.cover_i : null,
    ia,
  };
}

export const olCover = (doc: Pick<OlDoc, "coverId" | "ia">, size: "M" | "L" = "M") => (doc.coverId ? `https://covers.openlibrary.org/b/id/${doc.coverId}-${size}.jpg` : doc.ia[0] ? `https://archive.org/services/img/${doc.ia[0]}` : null);

/** Public-domain books with scans, from an Open Library search answer. */
export function parseOpenLibrarySearch(json: unknown, limit = 8): FoundBook[] {
  const docs = (json as { docs?: unknown[] } | null)?.docs;
  if (!Array.isArray(docs)) return [];
  const out: FoundBook[] = [];
  for (const raw of docs) {
    const d = olDoc(raw);
    if (!d) continue;
    out.push({ ref: `ol:${d.workId}`, source: "ol", title: d.title, author: d.author, year: d.year, language: d.language, cover: olCover(d), page: `https://openlibrary.org/works/${d.workId}`, format: "pdf", why: null });
    if (out.length >= limit) break;
  }
  return out;
}

export interface IaFile {
  name: string;
  format: string;
  size: number;
}

/**
 * The file to download from an Internet Archive item, or null when the item isn't free to download (lending only,
 * dark) or has nothing a shelf can hold. A PDF with its text layer first (the reader reflows it), then EPUB.
 */
export function pickIaFile(meta: unknown, maxBytes: number): (IaFile & { kind: "pdf" | "epub" }) | null {
  const m = meta as { metadata?: Record<string, unknown>; files?: unknown[]; is_dark?: unknown } | null;
  if (!m?.metadata || m.is_dark) return null;
  const restricted = m.metadata["access-restricted-item"];
  if (restricted === true || restricted === "true") return null;
  const files: IaFile[] = (Array.isArray(m.files) ? m.files : [])
    .map((f) => f as Record<string, unknown>)
    .map((f) => ({ name: typeof f.name === "string" ? f.name : "", format: typeof f.format === "string" ? f.format : "", size: Number(f.size) || 0 }))
    .filter((f) => f.name && !f.name.includes("..") && !f.name.startsWith("/") && f.size > 0 && f.size <= maxBytes && !/encrypted|lcp/i.test(f.name + f.format));
  const pdf = files.find((f) => f.format === "Text PDF" && /\.pdf$/i.test(f.name));
  if (pdf) return { ...pdf, kind: "pdf" };
  const epub = files.find((f) => f.format === "EPUB" && /\.epub$/i.test(f.name));
  if (epub) return { ...epub, kind: "epub" };
  return null;
}

export const iaFileUrl = (identifier: string, name: string) => `https://archive.org/download/${encodeURIComponent(identifier)}/${name.split("/").map(encodeURIComponent).join("/")}`;

// --- Putting results together --------------------------------------------------------------------------------------

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const surname = (a: string | null) => (a ? (norm(a.split(",")[0]!).split(" ").pop() ?? "") : "");
/** Gutenberg says "Marcus Aurelius, Emperor of Rome", Open Library "Marcus Aurelius": compare the first name given. */
const dedupeKey = (b: FoundBook) => `${norm(b.title.split(/[:;(]/)[0]!).slice(0, 40)}|${surname(b.author)}`;

/** One list: the same book from two sources once (Gutenberg's edition first, it's a clean ebook), at most `max`. */
export function mergeResults(lists: FoundBook[][], max = 24): FoundBook[] {
  const seen = new Set<string>();
  const refs = new Set<string>();
  const out: FoundBook[] = [];
  const all = lists.flat().sort((a, b) => (a.source === b.source ? 0 : a.source === "gutenberg" ? -1 : 1));
  for (const b of all) {
    const key = dedupeKey(b);
    if (refs.has(b.ref) || seen.has(key)) continue;
    refs.add(b.ref);
    seen.add(key);
    out.push(b);
  }
  // Back in each source's own order of relevance, interleaved, so neither source buries the other.
  const g = out.filter((b) => b.source === "gutenberg");
  const o = out.filter((b) => b.source === "ol");
  const mixed: FoundBook[] = [];
  for (let i = 0; mixed.length < max && (i < g.length || i < o.length); i++) {
    if (g[i]) mixed.push(g[i]!);
    if (o[i] && mixed.length < max) mixed.push(o[i]!);
  }
  return mixed;
}

/** Without CreativeMind: books whose title and author share the most words with the ask come first. */
export function plainRank(query: string, books: FoundBook[]): FoundBook[] {
  const words = new Set(norm(catalogueWords(query)).split(" ").filter((w) => w.length > 1));
  const score = (b: FoundBook) => {
    const have = new Set(norm(`${b.title} ${b.author ?? ""}`).split(" "));
    let s = 0;
    for (const w of words) if (have.has(w)) s += 1;
    return s;
  };
  return books
    .map((b, i) => ({ b, i, s: score(b) }))
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .map((x) => x.b);
}

/** Results in the order CreativeMind chose, with its few words on each; anything it left out stays out. */
export function applyRanking(books: FoundBook[], picks: Array<{ ref: string; why: string | null }>): FoundBook[] {
  const byRef = new Map(books.map((b) => [b.ref, b]));
  return picks.flatMap((p) => {
    const b = byRef.get(p.ref);
    return b ? [{ ...b, why: p.why ? plain(p.why, 100) || null : null }] : [];
  });
}
