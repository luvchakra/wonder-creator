import "server-only";
import { DomainError, log } from "@wonder/core";
import { safeFetch } from "@wonder/core/server";
import { planBookSearch, rankBookResults, type CreativeModelProvider } from "@wonder/creator-brain";
import type { Db } from "@wonder/db";
import { MATERIAL_BUCKET } from "@wonder/creator-library";
import { incomingPath, isOwnIncomingPath } from "@wonder/creator-send";
import { serviceClient } from "../supabase/service";
import {
  applyRanking,
  catalogueWords,
  FIND_RESULTS_MAX,
  FIND_SOURCES,
  gutenbergFile,
  iaFileUrl,
  mergeResults,
  OL_FIELDS,
  olCover,
  olDoc,
  parseGutenbergSearch,
  parseOpenLibrarySearch,
  parseRef,
  pickIaFile,
  plainRank,
  type FindResult,
  type FoundBook,
} from "./find";
import { BOOK_MAX_BYTES } from "./formats";
import { addBook, type Book } from "./service";

/**
 * Find a free book (docs/books.md › Find a free book), on the server. Searches and downloads go only to Project
 * Gutenberg, Open Library and the Internet Archive, through `safeFetch`, with addresses built from catalogue ids.
 * A found book is downloaded into the creator's own incoming folder, exactly like an upload, so it can be tried in the
 * reader first; nothing is on the shelf until it is saved, which goes through `addBook` and its checks.
 */

const UA = "WonderCreatorBooks/1.0 (+https://creator.wonderapps.biz/help/books)";

/** JSON from a catalogue. Open Library's front door drops the odd request, so a failure is tried once more. */
async function getJson(url: string, timeoutMs = 9000, tries = 2): Promise<unknown> {
  for (let i = 1; ; i++) {
    try {
      const res = await safeFetch(url, { accept: "application/json", userAgent: UA, timeoutMs, maxBytes: 3_000_000 });
      if (res.status !== 200 || res.truncated) throw new Error(`status ${res.status}`);
      return JSON.parse(new TextDecoder().decode(res.body));
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 400));
    }
  }
}

async function searchGutenberg(q: string): Promise<FoundBook[]> {
  const res = await safeFetch(`https://www.gutenberg.org/ebooks/search.opds/?query=${encodeURIComponent(q)}`, { accept: "application/atom+xml", userAgent: UA, timeoutMs: 9000, maxBytes: 1_500_000 });
  if (res.status !== 200) throw new Error(`status ${res.status}`);
  return parseGutenbergSearch(new TextDecoder().decode(res.body));
}

async function searchOpenLibrary(q: string): Promise<FoundBook[]> {
  return parseOpenLibrarySearch(await getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(`${q} ebook_access:public`)}&fields=${OL_FIELDS}&limit=12`));
}

/** Each search on both sources at once. A source that fails is named, not fatal. */
async function searchSources(searches: string[]): Promise<{ books: FoundBook[]; unreachable: string[] }> {
  const jobs = searches.flatMap((s) => [
    { source: "gutenberg" as const, run: searchGutenberg(s) },
    { source: "ol" as const, run: searchOpenLibrary(s) },
  ]);
  const settled = await Promise.allSettled(jobs.map((j) => j.run));
  const failed = new Set<string>();
  const lists: FoundBook[][] = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") lists.push(r.value);
    else failed.add(jobs[i]!.source);
  });
  // A source counts as unreachable only when every search to it failed.
  const reached = new Set(settled.flatMap((r, i) => (r.status === "fulfilled" ? [jobs[i]!.source] : [])));
  const unreachable = [...failed].filter((s) => !reached.has(s as "gutenberg" | "ol")).map((s) => FIND_SOURCES[s as "gutenberg" | "ol"].name);
  if (unreachable.length === 2) throw new DomainError("provider_unavailable", "We couldn't reach the free libraries just now. Try again in a moment.");
  return { books: mergeResults(lists), unreachable };
}

/**
 * Look for a free, legal copy of what the creator asked for. With a live model, CreativeMind turns the ask into
 * catalogue searches and orders what comes back; without one, the words go to the catalogues as typed (invariant 7:
 * no pretend intelligence). The model never sees anything but the ask and the catalogue lines.
 */
export async function findBooks(provider: CreativeModelProvider, query: string): Promise<FindResult> {
  const live = provider.live;
  let searches = [catalogueWords(query)];
  let understood: string | null = null;
  let ai = false;
  if (live) {
    try {
      const plan = await planBookSearch(provider, query);
      searches = [...new Set([...plan.searches.map(catalogueWords), catalogueWords(query)])].slice(0, 3);
      understood = plan.understood;
      ai = true;
    } catch (e) {
      log("warn", "books.find.plan_failed", { reason: e instanceof Error ? e.message.slice(0, 120) : "unknown" });
    }
  }
  const { books, unreachable } = await searchSources(searches);
  let results = plainRank(query, books);
  if (ai && books.length) {
    try {
      const picks = await rankBookResults(provider, query, books.map((b) => ({ ref: b.ref, title: b.title, author: b.author, source: FIND_SOURCES[b.source].name, year: b.year, language: b.language })));
      // An empty answer is the model saying nothing fits; trust that, the sheet says so plainly.
      results = applyRanking(books, picks);
    } catch (e) {
      log("warn", "books.find.rank_failed", { reason: e instanceof Error ? e.message.slice(0, 120) : "unknown" });
    }
  }
  return { query, understood, ai, results: results.slice(0, FIND_RESULTS_MAX), unreachable };
}

// --- Trying and saving a found book --------------------------------------------------------------------------------

interface Resolved {
  url: string;
  name: string;
  title: string | null;
  author: string | null;
  cover: string | null;
}

/** Where a found book's file is, decided here from its catalogue id. Only public-domain, freely downloadable copies. */
async function resolve(ref: string): Promise<Resolved> {
  const r = parseRef(ref);
  if (!r) throw new DomainError("validation", "That isn't a book we can fetch.");
  if (r.source === "gutenberg") return { url: gutenbergFile(r.id), name: `pg${r.id}.epub`, title: null, author: null, cover: null };

  // Open Library must still list the work as public domain; then the first of its scans that is free to download.
  const search = (await getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(`key:/works/${r.id}`)}&fields=${OL_FIELDS}&limit=1`).catch(() => {
    throw new DomainError("provider_unavailable", "We couldn't reach Open Library just now. Try again in a moment.");
  })) as { docs?: unknown[] };
  const doc = olDoc(search.docs?.[0]);
  if (!doc) throw new DomainError("validation", "This book isn't free to download.");
  for (const id of doc.ia.slice(0, 4)) {
    const meta = await getJson(`https://archive.org/metadata/${encodeURIComponent(id)}`).catch(() => null);
    const file = meta ? pickIaFile(meta, BOOK_MAX_BYTES) : null;
    if (file) return { url: iaFileUrl(id, file.name), name: `${id}.${file.kind}`, title: doc.title, author: doc.author, cover: olCover(doc, "L") };
  }
  throw new DomainError("validation", "There's no free copy of this book to download, only copies to borrow.");
}

/**
 * Download a found book into the creator's own incoming folder, to try in the reader. Returns a short-lived link to it.
 * The bytes are not trusted here; saving runs them through the same checks as any upload.
 */
export async function openFoundBook(creatorId: string, ref: string): Promise<{ path: string; fileUrl: string }> {
  const target = await resolve(ref);
  const res = await safeFetch(target.url, { accept: "application/epub+zip,application/pdf,*/*;q=0.5", userAgent: UA, timeoutMs: 90_000, maxBytes: BOOK_MAX_BYTES + 1, maxRedirects: 5 }).catch(() => {
    throw new DomainError("provider_unavailable", "We couldn't download this book just now. Try again in a moment.");
  });
  if (res.status !== 200 || !res.body.byteLength) throw new DomainError("provider_failed", "The library didn't hand over this book. Try another edition.");
  if (res.truncated) throw new DomainError("payload_too_large", `This book is over ${Math.round(BOOK_MAX_BYTES / 1024 / 1024)} MB, the most a shelf takes.`);
  const path = incomingPath(creatorId);
  const storage = serviceClient().storage.from(MATERIAL_BUCKET);
  const up = await storage.upload(path, res.body, { contentType: "application/octet-stream" });
  if (up.error) throw new DomainError("provider_failed", "We couldn't keep this book for you to try. Please try again.");
  const signed = await storage.createSignedUrl(path, 3600);
  if (!signed.data?.signedUrl) throw new DomainError("provider_failed", "We couldn't open this book. Please try again.");
  return { path, fileUrl: signed.data.signedUrl };
}

/** A found book that was tried and not kept: its file goes. Never one already on the shelf. */
export async function discardFoundBook(creatorId: string, path: string): Promise<void> {
  if (!isOwnIncomingPath(creatorId, path)) throw new DomainError("forbidden", "That file doesn't belong to you.");
  const service = serviceClient();
  const { data } = await service.from("storage_objects").select("id").eq("creator_id", creatorId).eq("path", path).limit(1);
  if (data?.length) return;
  await service.storage.from(MATERIAL_BUCKET).remove([path]);
}

/**
 * Put a found book on the shelf: the downloaded file (or a fresh download when it wasn't tried first) goes through
 * `addBook`, like any upload. An Internet Archive scan carries no useful title or cover of its own, so the catalogue's
 * are used; Gutenberg's EPUBs carry their own.
 */
export async function saveFoundBook(db: Db, creatorId: string, input: { ref: string; path?: string | null }): Promise<Book> {
  if (input.path && !isOwnIncomingPath(creatorId, input.path)) throw new DomainError("forbidden", "That file doesn't belong to you.");
  // A book already fetched to try is kept even if the catalogue can't be asked again for its title and cover.
  const target = input.path ? await resolve(input.ref).catch(() => null) : await resolve(input.ref);
  const path = input.path ?? (await openFoundBook(creatorId, input.ref)).path;
  let cover: Uint8Array | null = null;
  if (target?.cover) {
    const res = await safeFetch(target.cover, { accept: "image/*", userAgent: UA, timeoutMs: 8000, maxBytes: 3 * 1024 * 1024 }).catch(() => null);
    if (res?.status === 200 && !res.truncated && /^image\//.test(res.contentType)) cover = res.body;
  }
  const meta = target?.title ? { title: target.title, author: target.author } : null;
  return addBook(db, creatorId, { path, name: target?.name ?? null, cover, meta });
}
