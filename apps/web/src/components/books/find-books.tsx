"use client";
import { Dialog, DialogContent, KIT, KitArt } from "@wonder/ui";
import { Check, CircleAlert, Loader2, Search, Sparkles } from "lucide-react";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { FIND_QUERY_MAX, FIND_SOURCES, SOURCES_IN_WORDS, type FindResult, type FoundBook } from "@/lib/books/find";
import type { Book } from "@/lib/books/service";
import { BookCover } from "./cover";

/**
 * Find a free book (docs/books.md › Find a free book): type a title, an author or what you'd like to read; CreativeMind
 * reads the ask (when it's connected) and the free, legal libraries answer. A result is one button: it fetches the
 * book and opens it in the reader to try, where Save to shelf puts it on the shelf like any upload.
 */
const Reader = dynamic(() => import("./reader").then((m) => m.Reader), { ssr: false });

type Trying = { book: FoundBook; path: string; fileUrl: string };

export function FindBooks({ open, onOpenChange, onAdded }: { open: boolean; onOpenChange: (o: boolean) => void; onAdded: (book: Book) => void }) {
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<FindResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [trying, setTrying] = useState<Trying | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const asked = useRef(0);

  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const query = q.trim();
    if (query.length < 2) return;
    const n = ++asked.current;
    setSearching(true);
    setError(null);
    try {
      const r = await api<FindResult>(`/api/v1/books/find?q=${encodeURIComponent(query)}`);
      if (n === asked.current) setResult(r);
    } catch (err) {
      if (n === asked.current) setError(errorMessage(err));
    } finally {
      if (n === asked.current) setSearching(false);
    }
  };

  const tryBook = async (book: FoundBook) => {
    if (opening) return;
    setOpening(book.ref);
    setError(null);
    try {
      const { path, fileUrl } = await api<{ path: string; fileUrl: string }>("/api/v1/books/find", { method: "POST", json: { ref: book.ref } });
      setTrying({ book, path, fileUrl });
    } catch (err) {
      setError(`${book.title}: ${errorMessage(err)}`);
    } finally {
      setOpening(null);
    }
  };

  const closeTrying = (keep = false) => {
    const t = trying;
    setTrying(null);
    // A book tried and not kept leaves nothing behind.
    if (t && !keep) void api("/api/v1/books/find", { method: "DELETE", json: { path: t.path } }).catch(() => undefined);
  };

  const save = async () => {
    if (!trying) return;
    setSaving(true);
    try {
      const { book } = await api<{ book: Book }>("/api/v1/books/find/save", { method: "POST", json: { ref: trying.book.ref, path: trying.path } });
      onAdded(book);
      setSaved((s) => new Set(s).add(trying.book.ref));
      closeTrying(true);
    } catch (err) {
      setError(`${trying.book.title}: ${errorMessage(err)}`);
      closeTrying(true);
    } finally {
      setSaving(false);
    }
  };

  const nothing = result && !result.results.length;

  return (
    <>
      {/* The sheet steps aside while a book is being tried, and comes back with the same results. */}
      <Dialog open={open && !trying} onOpenChange={onOpenChange}>
        <DialogContent title="Find a free book" wide art={KIT.painted.lavenderSprig}>
          <form onSubmit={(e) => void search(e)} role="search" className="relative">
            <label htmlFor="find-book-q" className="sr-only">
              A title, an author, or what you&rsquo;d like to read
            </label>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
            <input
              id="find-book-q"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              maxLength={FIND_QUERY_MAX}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="A title, an author, or what you’d like to read"
              className="h-12 w-full rounded-full border border-border bg-surface pl-10 pr-[5.5rem] text-[15px] text-ink shadow-[0_3px_12px_-6px_rgb(107_91_149/0.25)] placeholder:text-ink-subtle focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
            />
            <button
              type="submit"
              disabled={searching || q.trim().length < 2}
              className="absolute right-1 top-1/2 inline-flex h-10 -translate-y-1/2 items-center rounded-full bg-[image:var(--gradient-primary)] px-4 text-[14px] font-semibold text-white disabled:opacity-50 before:absolute before:-inset-y-0.5 before:inset-x-0 before:content-['']"
            >
              {searching ? <Loader2 className="size-4 motion-safe:animate-spin" aria-label="Searching" /> : "Find"}
            </button>
          </form>
          <p className="mt-2 px-1 text-[12.5px] text-ink-subtle">Free, legal ebooks from {SOURCES_IN_WORDS}. Try one before you keep it.</p>

          {error ? (
            <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-danger-soft/50 px-3 py-2 text-[13px] text-ink">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
              <span className="[overflow-wrap:anywhere]">{error}</span>
            </p>
          ) : null}

          <div aria-live="polite" className="mt-3">
            {searching ? (
              <div role="status">
                <p className="mb-2 flex items-center gap-1.5 text-[13px] text-ink-muted">
                  <Sparkles className="size-3.5 text-accent-ink" aria-hidden /> Looking through the free libraries…
                </p>
                <ul aria-hidden className="divide-y divide-border-soft">
                  {[0, 1, 2].map((i) => (
                    <li key={i} className="flex gap-3 py-2.5">
                      <span className="block h-[78px] w-[52px] shrink-0 rounded-[2px_6px_6px_2px] bg-accent-soft/60 motion-safe:animate-pulse" />
                      <span className="flex-1 space-y-2 pt-1">
                        <span className="block h-3.5 w-3/5 rounded-full bg-surface-muted motion-safe:animate-pulse" />
                        <span className="block h-3 w-2/5 rounded-full bg-surface-muted motion-safe:animate-pulse" />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : nothing ? (
              <div className="relative overflow-hidden rounded-2xl border border-border-soft px-4 py-5 text-center">
                <KitArt art={KIT.wash.washPeach} className="pointer-events-none absolute inset-0 size-full object-cover opacity-40" />
                <p className="relative font-display text-[19px] leading-snug text-ink">No free copy of “{result.query}”</p>
                <p className="relative mx-auto mt-1 max-w-sm text-[13.5px] text-ink-muted">
                  We only look in {SOURCES_IN_WORDS}, so books still in copyright aren&rsquo;t here. Try the author&rsquo;s name, or an older title.
                </p>
              </div>
            ) : result ? (
              <>
                {result.understood ? (
                  <p className="mb-1 flex items-start gap-1.5 text-[13px] text-ink-muted">
                    <Sparkles className="mt-0.5 size-3.5 shrink-0 text-accent-ink" aria-hidden />
                    <span>
                      Looking for <span className="font-display italic text-ink">{result.understood}</span>
                    </span>
                  </p>
                ) : null}
                <ul className="divide-y divide-border-soft">
                  {result.results.map((b) => (
                    <FoundRow key={b.ref} book={b} opening={opening === b.ref} busy={!!opening} saved={saved.has(b.ref)} onTry={() => void tryBook(b)} />
                  ))}
                </ul>
                {result.unreachable.length ? <p className="mt-2 text-[12px] text-ink-subtle">{result.unreachable.join(" and ")} couldn&rsquo;t be reached just now, so some books may be missing.</p> : null}
              </>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {trying ? (
        <Reader
          id={`found:${trying.book.ref}`}
          version={trying.path}
          title={trying.book.title}
          author={trying.book.author}
          format={trying.book.format}
          fileUrl={trying.fileUrl}
          position={null}
          progress={0}
          preview={{ onClose: () => closeTrying(), onSave: () => void save(), saving }}
        />
      ) : null}
    </>
  );
}

function FoundRow({ book, opening, busy, saved, onTry }: { book: FoundBook; opening: boolean; busy: boolean; saved: boolean; onTry: () => void }) {
  const [broken, setBroken] = useState(false);
  const meta = [book.author, book.year ? String(book.year) : null, book.language && book.language !== "English" ? book.language : null].filter(Boolean).join(" · ");
  return (
    <li>
      <button
        type="button"
        onClick={onTry}
        disabled={busy && !opening}
        aria-busy={opening || undefined}
        className="group flex w-full items-start gap-3 rounded-xl py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
      >
        <span aria-hidden className="relative block w-[52px] shrink-0">
          <BookCover title={book.title} size="sm" className="w-[52px]" />
          {book.cover && !broken ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={book.cover} alt="" width={52} height={78} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="absolute inset-0 size-full rounded-[2px_6px_6px_2px] object-cover" />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block font-display text-[16px] leading-snug text-ink group-hover:text-accent-ink">{book.title}</span>
          {meta ? <span className="line-clamp-1 block text-[13px] text-ink-muted">{meta}</span> : null}
          {book.why ? <span className="mt-0.5 line-clamp-2 block text-[12.5px] italic text-ink-muted">{book.why}</span> : null}
          <span className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-subtle">
            {opening ? (
              <>
                <Loader2 className="size-3.5 motion-safe:animate-spin text-accent-ink" aria-hidden /> Fetching the book…
              </>
            ) : saved ? (
              <>
                <Check className="size-3.5 text-success-ink" aria-hidden /> On your shelf
              </>
            ) : (
              <>
                {FIND_SOURCES[book.source].name} · {book.source === "gutenberg" ? "EPUB" : "Scanned book"} · <span className="font-medium text-accent-ink">Read</span>
              </>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

