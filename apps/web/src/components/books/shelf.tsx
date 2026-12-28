"use client";
import { Button, ConfirmDialog, Dialog, DialogContent, Field, Input, KIT, KitArt, Menu, MenuContent, MenuItem, MenuTrigger, cn } from "@wonder/ui";
import { BookOpen, Check, CircleAlert, Loader2, MoreHorizontal, Pencil, Plus, Search, Send, Trash2, Upload, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "@/components/link";
import { type Ref, useCallback, useEffect, useId, useRef, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { cacheForget } from "@/lib/books/local-cache";
import { BOOK_ACCEPT, BOOK_MAX_BYTES, BOOKS_PER_UPLOAD, FORMATS_IN_WORDS, FORMAT_LABEL, chooseBooks, READABLE, kindleErrorMessage, sizeLabel } from "@/lib/books/formats";
import type { Book, KindleSettings } from "@/lib/books/service";
import type { SheetReason } from "./send-to-kindle";
import { droppedFiles } from "@/lib/books/drop";
import { uploadBook } from "@/lib/books/upload";
import { usePoll } from "@/lib/use-poll";
import { BookCover } from "./cover";
import { BackLink } from "@/components/back-link";

// The search sheet and its reader load only when Find a book is opened (docs/performance.md).
const FindBooks = dynamic(() => import("./find-books").then((m) => m.FindBooks), { ssr: false });
const SendToKindle = dynamic(() => import("./send-to-kindle").then((m) => m.SendToKindle), { ssr: false });

/**
 * The shelf (docs/books.md): a creator's own books as a catalogue of covers. One dominant action, Add books: on a phone
 * it opens the device's picker; with a mouse it opens a drop zone that also browses. Files (and folders of them) can be
 * dropped anywhere on the page too. A cover is one link into the reader; everything rare (send again, rename, remove) is in the cover's
 * menu. Each book says where it stands with the Kindle in words and an icon, never colour alone.
 */
type Pending = { key: string; name: string };

/** The reader's address for a book. An id is only ever a UUID; anything else goes to the shelf. */
const bookHref = (id: string) => (/^[0-9a-f-]{36}$/i.test(id) ? `/books/${encodeURIComponent(id)}` : "/books");
const pct = (p: number) => `${Math.max(1, Math.round(p * 100))}%`;
/** A touch screen with no mouse: nothing to drag from, so Add books goes straight to the picker. */
const touchOnly = () => typeof window !== "undefined" && window.matchMedia("(hover: none) and (pointer: coarse)").matches;

export function Shelf({ initial, next: initialNext, reading, kindle: initialKindle }: { initial: Book[]; next: string | null; reading: Book | null; kindle: KindleSettings }) {
  const [kindle, setKindle] = useState(initialKindle);
  const [books, setBooks] = useState(initial);
  const [next, setNext] = useState(initialNext);
  const [pending, setPending] = useState<Pending[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [editing, setEditing] = useState<Book | null>(null);
  const [removing, setRemoving] = useState<Book | null>(null);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [finding, setFinding] = useState(false);
  // The Send to Kindle sheet opens only to set emailing up, to say why a send failed, or when a book hasn't arrived.
  const [sheet, setSheet] = useState<{ book: Book; reason: SheetReason } | null>(null);
  const emailing = !!(kindle.email && kindle.sender);
  // Books this page sent: if one comes back failed, the sheet opens with why.
  const justSent = useRef(new Set<string>());
  const [findOpened, setFindOpened] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);

  const add = useCallback(async (list: File[]) => {
    if (!list.length) return;
    setChoosing(false);
    const { books: files, problems: left } = chooseBooks(list, BOOKS_PER_UPLOAD);
    if (left.length) setProblems((p) => [...p, ...left]);
    if (!files.length) return;
    const batch = files.map((f, i) => ({ key: `${Date.now()}-${i}`, name: f.name, file: f }));
    setPending((p) => [...batch.map(({ key, name }) => ({ key, name })), ...p]);
    // One at a time: a phone's connection, and the server reading each book, are happier that way.
    for (const b of batch) {
      try {
        const book = await uploadBook(b.file);
        setBooks((all) => [book, ...all]);
      } catch (e) {
        setProblems((p) => [...p, errorMessage(e)]);
      } finally {
        setPending((p) => p.filter((x) => x.key !== b.key));
      }
    }
  }, []);

  // Drop files anywhere on the page.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current += 1;
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setDragging(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDragging(false);
      void droppedFiles(e.dataTransfer!).then(add);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [add]);

  // While a book is on its way to the Kindle, ask how it went (one request; stops when nothing is sending).
  const sending = books.some((b) => b.kindle.status === "sending");
  usePoll(
    async () => {
      const fresh = await api<{ books: Book[] }>("/api/v1/books");
      const byId = new Map(fresh.books.map((b) => [b.id, b]));
      setBooks((all) => all.map((b) => (byId.has(b.id) ? { ...b, kindle: byId.get(b.id)!.kindle } : b)));
      for (const id of [...justSent.current]) {
        const b = byId.get(id);
        if (!b || b.kindle.status === "sending") continue;
        justSent.current.delete(id);
        if (b.kindle.status === "failed") setSheet((s) => s ?? { book: b, reason: { kind: "failed", error: b.kindle.error } });
      }
    },
    4000,
    sending,
    { backoff: true, maxMs: 20_000 },
  );

  const send = async (b: Book) => {
    setBooks((all) => all.map((x) => (x.id === b.id ? { ...x, kindle: { ...x.kindle, status: "sending", error: null } } : x)));
    justSent.current.add(b.id);
    try {
      await api(`/api/v1/books/${b.id}/kindle`, { method: "POST" });
    } catch (e) {
      justSent.current.delete(b.id);
      setBooks((all) => all.map((x) => (x.id === b.id ? b : x)));
      setSheet({ book: b, reason: { kind: "failed", error: null, message: errorMessage(e) } });
    }
  };
  /** One press: email it when emailing is set up; otherwise open the sheet to set it up (or use Amazon's way). */
  const sendToKindle = (b: Book) => (emailing ? void send(b) : setSheet({ book: b, reason: { kind: "setup" } }));

  const more = async () => {
    if (!next) return;
    setLoadingMore(true);
    try {
      const page = await api<{ books: Book[]; next: string | null }>(`/api/v1/books?before=${encodeURIComponent(next)}`);
      setBooks((all) => [...all, ...page.books.filter((b) => !all.some((x) => x.id === b.id))]);
      setNext(page.next);
    } catch (e) {
      setProblems((p) => [...p, errorMessage(e)]);
    } finally {
      setLoadingMore(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      await api(`/api/v1/books/${removing.id}`, { method: "DELETE" });
      void cacheForget(removing.id);
      setBooks((all) => all.filter((b) => b.id !== removing.id));
      setRemoving(null);
    } catch (e) {
      setProblems((p) => [...p, errorMessage(e)]);
    } finally {
      setBusy(false);
    }
  };

  const empty = !books.length && !pending.length;
  const current = reading && books.find((b) => b.id === reading.id) ? reading : null;

  return (
    <div className="relative space-y-4">
      <BackLink home="/" homeLabel="Home" className="-mb-3" />
      <header className="relative">
        <KitArt art={KIT.painted.lavenderSprig} sizes="7rem" className="pointer-events-none absolute -top-3 right-0 h-24 w-auto opacity-80 sm:h-28" />
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">Books</p>
        <h1 className="pr-24 font-display text-[30px] leading-tight text-ink sm:text-[40px]">Your shelf</h1>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button size="sm" aria-haspopup="dialog" onClick={() => (touchOnly() ? input.current?.click() : setChoosing(true))}>
            <Plus className="size-4" aria-hidden /> Add books
          </Button>
          <Button
            size="sm"
            variant="secondary"
            aria-haspopup="dialog"
            onClick={() => {
              setFindOpened(true);
              setFinding(true);
            }}
          >
            <Search className="size-4" aria-hidden /> Find a book
          </Button>
          {kindle.email ? (
            // Only for creators who set up emailing; everyone else sends from a book's menu with nothing to set up.
            <Link href="/settings?section=kindle" className="relative inline-flex min-h-11 items-center gap-1.5 text-[13px] text-ink-muted hover:text-accent-ink">
              <Send className="size-3.5 shrink-0" aria-hidden />
              <span>
                <span className="sr-only">Kindle settings: </span>
                {kindle.autoSend ? "New books go to " : "Kindle: "}
                <span className="font-medium text-ink">{kindle.email}</span>
              </span>
            </Link>
          ) : null}
        </div>
        <BookPicker ref={input} onFiles={(f) => void add(f)} />
      </header>

      {problems.length ? (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#f5d0d0] bg-danger-soft/50 px-3 py-2 text-[13px] text-ink">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
          <ul className="min-w-0 flex-1 space-y-0.5">
            {problems.map((p, i) => (
              <li key={i} className="[overflow-wrap:anywhere]">
                {p}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setProblems([])} aria-label="Dismiss" className="relative -my-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-ink-muted before:absolute before:-inset-1.5 before:content-[''] hover:bg-black/5">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}

      {current ? <ContinueReading book={current} /> : null}

      {empty ? (
        <div className="relative overflow-hidden rounded-3xl border border-border-soft bg-surface/80 px-5 py-9 text-center shadow-[0_10px_30px_-18px_rgb(107_91_149/0.35)]">
          <KitArt art={KIT.wash.washLavender} className="pointer-events-none absolute inset-0 size-full object-cover opacity-50" />
          <div className="relative mx-auto flex w-fit items-end gap-2" aria-hidden>
            <BookCover title="Letters to a young poet" size="sm" className="w-14 -rotate-6" />
            <BookCover title="A field guide to light" size="sm" className="w-16" />
            <BookCover title="The sea, the sea" size="sm" className="w-14 rotate-6" />
          </div>
          <p className="relative mt-5 font-display text-[22px] leading-snug text-ink">Nothing on your shelf yet</p>
          <p className="relative mx-auto mt-1 max-w-sm text-[14px] text-ink-muted">Add EPUB, PDF, Word or text files, or drop them here. Read them full screen, and have them sent to your Kindle.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-x-3.5 gap-y-5 min-[350px]:grid-cols-3 sm:grid-cols-4 sm:gap-x-5 md:grid-cols-5 lg:grid-cols-6">
          {pending.map((p) => (
            <li key={p.key} aria-busy="true">
              <span className="relative block aspect-[2/3] overflow-hidden rounded-[3px_8px_8px_3px] bg-surface-muted shadow-[0_6px_14px_-6px_rgb(30_27_75/0.2)]">
                <span className="absolute inset-0 motion-safe:animate-pulse bg-gradient-to-br from-accent-soft/70 to-surface-muted" />
                <Loader2 className="absolute left-1/2 top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 text-accent-ink motion-safe:animate-spin" aria-hidden />
              </span>
              <p className="mt-2 line-clamp-2 text-[13px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">{p.name}</p>
              <p className="text-[12px] text-ink-subtle">Adding…</p>
            </li>
          ))}
          {books.map((b, i) => (
            <BookCard key={b.id} book={b} priority={i < 6} kindle={kindle} onSend={() => sendToKindle(b)} onProblem={() => setSheet({ book: b, reason: { kind: "failed", error: b.kindle.error } })} onMissing={() => setSheet({ book: b, reason: { kind: "missing" } })} onEdit={() => setEditing(b)} onRemove={() => setRemoving(b)} />
          ))}
        </ul>
      )}

      {next ? (
        <div className="flex justify-center pt-1">
          <Button variant="secondary" size="sm" loading={loadingMore} onClick={() => void more()}>
            Show more
          </Button>
        </div>
      ) : null}

      {dragging && !choosing ? (
        <div aria-hidden className="pointer-events-none fixed inset-3 z-[60] flex items-center justify-center rounded-3xl border-2 border-dashed border-accent bg-accent-softer/90">
          <p className="font-display text-[26px] text-accent-ink">Drop to add to your shelf</p>
        </div>
      ) : null}

      {sheet ? <SendToKindle key={sheet.book.id} book={sheet.book} kindle={kindle} reason={sheet.reason} onClose={() => setSheet(null)} onEmail={(b) => void send(b)} onSaved={setKindle} /> : null}
      {findOpened ? <FindBooks open={finding} onOpenChange={setFinding} onAdded={(book) => setBooks((all) => [book, ...all.filter((b) => b.id !== book.id)])} /> : null}
      <AddBooks open={choosing} onOpenChange={setChoosing} dragging={dragging} onFiles={(f) => void add(f)} />
      <EditBook
        book={editing}
        onClose={() => setEditing(null)}
        onSaved={(id, title, author) => {
          setBooks((all) => all.map((b) => (b.id === id ? { ...b, title, author } : b)));
          setEditing(null);
        }}
      />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => (o ? null : setRemoving(null))}
        title="Remove this book?"
        body={removing ? `“${removing.title}” and your place in it will be deleted from your shelf. A copy already on your Kindle stays there.` : ""}
        confirmLabel="Remove"
        destructive
        busy={busy}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

function ContinueReading({ book }: { book: Book }) {
  return (
    <Link
      href={bookHref(book.id)}
      className="group relative flex items-center gap-4 overflow-hidden rounded-3xl border border-border-soft bg-surface/85 p-3.5 shadow-[0_2px_4px_rgb(107_91_149/0.06),0_18px_40px_-22px_rgb(107_91_149/0.45)] sm:gap-6 sm:p-5"
    >
      <KitArt art={KIT.wash.washPeach} className="pointer-events-none absolute inset-0 size-full object-cover opacity-60" />
      <KitArt art={KIT.painted.blossomSprig} sizes="8rem" className="pointer-events-none absolute -bottom-4 right-1 hidden h-32 w-auto opacity-70 sm:block" />
      <BookCover title={book.title} author={book.author} src={book.cover} priority className="relative w-[92px] shrink-0 sm:w-[124px]" />
      <span className="relative min-w-0 flex-1">
        <span className="block text-[12px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">Continue reading</span>
        <span className="mt-1 line-clamp-3 block font-display text-[22px] leading-[1.15] text-ink group-hover:text-accent-ink sm:text-[30px]">{book.title}</span>
        {book.author ? <span className="mt-1 line-clamp-1 block font-display text-[14px] italic text-ink-muted sm:text-[16px]">{book.author}</span> : null}
        <span className="mt-3 flex max-w-xs items-center gap-2.5">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-label="Read so far" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(book.progress * 100)}>
            <span className="block h-full rounded-full bg-accent" style={{ width: pct(book.progress) }} />
          </span>
          <span className="text-[12.5px] tabular-nums text-ink-muted">{pct(book.progress)}</span>
        </span>
      </span>
    </Link>
  );
}

function BookCard({
  book,
  priority,
  kindle,
  onSend,
  onProblem,
  onMissing,
  onEdit,
  onRemove,
}: {
  book: Book;
  priority: boolean;
  kindle: KindleSettings;
  onSend: () => void;
  onProblem: () => void;
  onMissing: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  // The emailed state (Sending, Sent, Not sent) only means something to a creator who set up emailing.
  const emailing = !!(kindle.email && kindle.sender);
  const k = book.kindle;
  const readable = READABLE.includes(book.format);
  const name = `${book.title}${book.author ? `, by ${book.author}` : ""}`;
  const labelId = useId();
  const face = (
    <>
      <span className="relative block">
        <BookCover title={book.title} author={book.author} src={book.cover} priority={priority} className="motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:-translate-y-0.5" />
        {book.progress > 0 ? (
          <span aria-hidden className="absolute inset-x-[7%] bottom-1.5 h-[3px] overflow-hidden rounded-full bg-black/25">
            <span className="block h-full rounded-full bg-white" style={{ width: pct(book.progress) }} />
          </span>
        ) : null}
      </span>
      <span className="mt-2 line-clamp-2 block text-[13px] font-semibold leading-snug text-ink [overflow-wrap:anywhere] group-hover:text-accent-ink">{book.title}</span>
      {book.author ? <span className="line-clamp-1 block text-[12px] text-ink-muted">{book.author}</span> : null}
    </>
  );
  return (
    <li className="relative min-w-0">
      {readable ? (
        <Link href={bookHref(book.id)} aria-labelledby={labelId} className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
          {/* The link's name, as text: the painted jacket repeats the title, so the cover itself isn't read out. */}
          <span id={labelId} className="sr-only">
            Read {name}
          </span>
          {face}
        </Link>
      ) : (
        <div className="group" title="This format reads on your Kindle">
          {face}
        </div>
      )}
      <p className="mt-0.5 flex min-h-5 items-center gap-1 text-[12px] text-ink-subtle">
        {k.status === "sent" ? (
          <>
            <Check className="size-3.5 shrink-0 text-success-ink" aria-hidden /> <span className="text-success-ink">Sent to Kindle</span>
            {emailing ? (
              <>
                <span aria-hidden>·</span>
                <button type="button" onClick={onMissing} className="relative text-ink-subtle underline decoration-border underline-offset-2 before:absolute before:-inset-x-1 before:-inset-y-3 before:content-[''] hover:text-accent-ink">
                  Not there?
                </button>
              </>
            ) : null}
          </>
        ) : k.status === "sending" ? (
          <>
            <Loader2 className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden /> <span role="status">Sending to Kindle…</span>
          </>
        ) : k.status === "failed" && emailing ? (
          <button type="button" onClick={onProblem} title={kindleErrorMessage(k.error, kindle.maxBytes)} className="relative inline-flex items-center gap-1 text-left text-danger before:absolute before:-inset-x-1 before:-inset-y-3 before:content-[''] hover:underline">
            <CircleAlert className="size-3.5 shrink-0" aria-hidden />
            <span>
              Not sent · <span className="font-medium">Try again</span>
              <span className="sr-only">. {kindleErrorMessage(k.error, kindle.maxBytes)}</span>
            </span>
          </button>
        ) : (
          <span>
            {FORMAT_LABEL[book.format]} · {book.progress > 0 ? `${pct(book.progress)} read` : sizeLabel(book.sizeBytes)}
          </span>
        )}
      </p>
      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
            aria-label={`More for ${book.title}`}
            className="absolute right-1 top-1 inline-flex size-7 items-center justify-center rounded-full bg-white/85 text-ink shadow-[0_2px_6px_rgb(30_27_75/0.25)] backdrop-blur before:absolute before:-inset-2 before:content-[''] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent>
          {k.status !== "sending" ? (
            <MenuItem onSelect={onSend}>
              <Send className="size-4" aria-hidden /> {k.status === "sent" ? "Send to Kindle again" : "Send to Kindle"}
            </MenuItem>
          ) : null}
          <MenuItem onSelect={onEdit}>
            <Pencil className="size-4" aria-hidden /> Title and author
          </MenuItem>
          <MenuItem destructive onSelect={onRemove}>
            <Trash2 className="size-4" aria-hidden /> Remove
          </MenuItem>
        </MenuContent>
      </Menu>
      {!readable ? (
        <span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-white/85 px-1.5 py-0.5 text-[10.5px] font-medium text-ink shadow-sm">
          <BookOpen className="size-3" aria-hidden /> Kindle only
        </span>
      ) : null}
    </li>
  );
}

/** The device's file picker, several books at once. Hidden; a button opens it. */
function BookPicker({ ref, onFiles }: { ref: Ref<HTMLInputElement>; onFiles: (files: File[]) => void }) {
  return (
    <input
      ref={ref}
      type="file"
      multiple
      accept={BOOK_ACCEPT}
      className="sr-only"
      aria-label="Add books"
      tabIndex={-1}
      onChange={(e) => {
        onFiles(Array.from(e.target.files ?? []));
        e.target.value = "";
      }}
    />
  );
}

/**
 * Add books, with a mouse: one drop zone that is also the Browse button. Dropping works through the page's own handler
 * (anywhere, this zone included), so the zone only has to say so and light up.
 */
function AddBooks({ open, onOpenChange, dragging, onFiles }: { open: boolean; onOpenChange: (o: boolean) => void; dragging: boolean; onFiles: (files: File[]) => void }) {
  const hint = useId();
  // Its own picker, inside the dialog: focus going to one outside would close the dialog.
  const input = useRef<HTMLInputElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Add books" art={KIT.painted.lavenderSprig}>
        <button
          type="button"
          onClick={() => input.current?.click()}
          aria-describedby={hint}
          className={cn(
            "relative flex w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed px-4 py-9 text-center transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            dragging ? "border-accent bg-accent-softer" : "border-border hover:border-accent/60 hover:bg-accent-softer/50",
          )}
        >
          <KitArt art={KIT.wash.washLavender} className="pointer-events-none absolute inset-0 size-full object-cover opacity-40" />
          <span className="relative inline-flex size-11 items-center justify-center rounded-full bg-surface/90 text-accent-ink shadow-[0_4px_12px_-6px_rgb(30_27_75/0.35)]">
            <Upload className="size-5" aria-hidden />
          </span>
          <span className="relative font-display text-[20px] leading-snug text-ink">{dragging ? "Drop to add them" : "Drop books here"}</span>
          <span className="relative text-[14px] text-ink-muted">
            or <span className="font-medium text-accent-ink underline decoration-accent/40 underline-offset-4">browse your device</span>
          </span>
        </button>
        <p id={hint} className="mt-3 text-[12.5px] text-ink-subtle">
          {FORMATS_IN_WORDS} files, up to {Math.round(BOOK_MAX_BYTES / 1024 / 1024)} MB each and {BOOKS_PER_UPLOAD} at a time. A folder of books works too.
        </p>
        <BookPicker ref={input} onFiles={onFiles} />
      </DialogContent>
    </Dialog>
  );
}

function EditBook({ book, onClose, onSaved }: { book: Book | null; onClose: () => void; onSaved: (id: string, title: string, author: string | null) => void }) {
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  if (book && shown !== book.id) {
    setShown(book.id);
    setTitle(book.title);
    setAuthor(book.author ?? "");
    setError(null);
  }
  if (!book && shown) setShown(null);
  const save = async () => {
    if (!book) return;
    setSaving(true);
    setError(null);
    try {
      await api(`/api/v1/books/${book.id}`, { method: "PATCH", json: { title, author: author.trim() || null } });
      onSaved(book.id, title.trim(), author.trim() || null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={!!book} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent title="Title and author">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label="Title" htmlFor="book-title" error={error}>
            <Input id="book-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} required />
          </Field>
          <Field label="Author" htmlFor="book-author">
            <Input id="book-author" value={author} maxLength={200} onChange={(e) => setAuthor(e.target.value)} />
          </Field>
          <div className={cn("flex justify-end gap-2 pt-2")}>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={!title.trim()}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
