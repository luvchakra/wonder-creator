"use client";
import { creationPath } from "@wonder/creator-studio/pages";
import { BOOK_SECTIONS, SECTION, cardNumbers, lengthLabel, videoKind, type BookSection } from "@wonder/creator-studio/video-book";
import { Button, ConfirmDialog, ErrorState, IconButton, Input, KIT, KitArt, Menu, MenuContent, MenuItem, MenuTrigger, Skeleton, buttonClasses, chipBase, cn } from "@wonder/ui";
import { BookOpen, Clapperboard, Download, Loader2, MoreHorizontal, Pencil, Plus, Sparkles, Star, Trash2, Volume2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import { api, errorMessage } from "@/lib/client";
import { usePoll } from "@/lib/use-poll";
import { hasReference, masterOf, type BookCard, type VideoBook } from "@/lib/video-books/types";
import { Cuts } from "./cuts";

const CardSheet = dynamic(() => import("./card-sheet").then((m) => m.CardSheet), { ssr: false });
const DetailsSheet = dynamic(() => import("./details-sheet").then((m) => m.DetailsSheet), { ssr: false });

type Tab = BookSection | "cuts";
const WRITE_ERROR: Record<string, string> = {
  ai_not_connected: "CreativeMind isn’t connected, so the cards couldn’t be written. You can add them yourself.",
  write_failed: "The cards couldn’t be written this time. Nothing you added was changed.",
};

/**
 * One reference book (docs/video-books.md): sections of numbered cards, one section at a time. A card opens in a sheet
 * with its references, prompt and words. The page asks for the book again only while something is being made.
 */
export function Book({ initial, connected }: { initial: VideoBook; connected: { writing: boolean; pictures: boolean } }) {
  const router = useRouter();
  const [book, setBook] = useState(initial);
  const [tab, setTab] = useState<Tab>("character");
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState<"write" | "creation" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<{ done: number; total: number } | null>(null);

  const reload = useCallback(async () => {
    const res = await api<{ book: VideoBook }>(`/api/v1/video-books/${initial.id}`);
    setBook(res.book);
  }, [initial.id]);

  const writing = book.write.status === "writing";
  const making = book.items.some((i) => i.media.some((m) => m.status === "making"));
  usePoll(reload, 4000, writing || making, { backoff: true, maxMs: 12_000 });

  const numbers = cardNumbers(book.items);
  const cards = (s: BookSection) => book.items.filter((i) => i.section === s);
  const shown = tab === "cuts" ? [] : cards(tab);
  const referenced = book.items.filter(hasReference).length;
  const cover = cards("shot").map(masterOf).find(Boolean) ?? book.items.map(masterOf).find(Boolean) ?? null;
  const emptySections = BOOK_SECTIONS.some((s) => s !== "character" && !cards(s).length);
  const canWrite = connected.writing && !!book.story && emptySections && !writing;
  const current = book.items.find((i) => i.id === open) ?? null;

  async function act(kind: "write" | "creation" | "delete", run: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(errorMessage(e));
      setDeleting(false);
    } finally {
      setBusy(null);
    }
  }
  const write = () =>
    act("write", async () => {
      await api(`/api/v1/video-books/${book.id}/write`, { method: "POST" });
      setBook((b) => ({ ...b, write: { status: "writing", error: null } }));
    });
  const makeCreation = () =>
    act("creation", async () => {
      const { artifact } = await api<{ artifact: { id: string; artifactType: string } }>(`/api/v1/video-books/${book.id}/creation`, { method: "POST" });
      router.push(creationPath(artifact.id, artifact.artifactType));
    });

  async function saveCopy() {
    setSaving({ done: 0, total: 0 });
    setError(null);
    try {
      const { saveBookCopy } = await import("@/lib/video-books/saved-book");
      const url = URL.createObjectURL(await saveBookCopy(book, (done, total) => setSaving({ done, total })));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${book.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Reference book"}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl lg:max-w-none">
      <div className="flex items-center justify-between">
        <BackLink home="/video-books" homeLabel="Teasers & videos" />
        <Menu>
          <MenuTrigger asChild>
            <IconButton label="More for this book">
              <MoreHorizontal className="size-5" aria-hidden />
            </IconButton>
          </MenuTrigger>
          <MenuContent>
            <MenuItem onSelect={() => setEditing(true)}>
              <Pencil className="size-4" aria-hidden /> Story and details
            </MenuItem>
            {cards("shot").length ? (
              <MenuItem onSelect={() => void makeCreation()}>
                <Clapperboard className="size-4" aria-hidden /> Start a Video Creation
              </MenuItem>
            ) : null}
            {saving ? null : (
              <MenuItem onSelect={() => void saveCopy()}>
                <Download className="size-4" aria-hidden /> Save a copy
              </MenuItem>
            )}
            <MenuItem destructive onSelect={() => setDeleting(true)}>
              <Trash2 className="size-4" aria-hidden /> Delete this book
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>

      <header className="relative isolate flex min-h-[200px] flex-col justify-end overflow-hidden rounded-3xl bg-surface-muted p-4 shadow-[var(--shadow-card)] sm:min-h-[260px] sm:p-6">
        {cover?.src ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover.src} alt="" width={1600} height={670} fetchPriority="high" className="absolute inset-0 -z-10 size-full object-cover" />
            <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/40 to-black/10" />
          </>
        ) : (
          <>
            <KitArt art={KIT.wash.washLavender} priority className="absolute inset-0 -z-10 size-full object-cover" />
            <KitArt art={KIT.painted.flowerBranch} sizes="16rem" priority className="absolute -right-4 -top-4 -z-10 h-[80%] w-auto opacity-90" />
          </>
        )}
        <h1 className={cn("max-w-[18ch] text-balance font-display text-[32px] leading-[1.08] sm:text-[48px]", cover?.src ? "text-white" : "text-ink")}>{book.title}</h1>
        <p className={cn("mt-1.5 text-[13px]", cover?.src ? "text-white/90" : "text-ink-muted")}>
          {[videoKind(book.kind).label, lengthLabel(book.durationS), book.items.length ? `${referenced} of ${book.items.length} cards have a reference` : null].filter(Boolean).join(" · ")}
        </p>
        {book.items.length ? (
          <div className="mt-3">
            <Link href={`/video-books/${book.id}/print`} className={buttonClasses({ size: "sm" })}>
              <BookOpen className="size-4" aria-hidden /> Open the reference book
            </Link>
          </div>
        ) : null}
      </header>

      <div aria-live="polite" className="mt-3 space-y-3 empty:hidden">
        {writing ? (
          <p className="flex items-center gap-2.5 rounded-2xl bg-accent-softer px-3 py-2.5 text-[14px] text-ink">
            <Loader2 className="size-4 shrink-0 text-accent motion-safe:animate-spin" aria-hidden />
            Writing your cards from the story. This takes a minute or two, and carries on if you leave.
          </p>
        ) : book.write.status === "failed" ? (
          <ErrorState title="The cards weren’t written" body={WRITE_ERROR[book.write.error ?? ""] ?? WRITE_ERROR.write_failed!} onRetry={canWrite ? () => void write() : undefined} />
        ) : canWrite ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-accent-softer px-3 py-2">
            <p className="min-w-0 flex-1 basis-56 text-[14px] text-ink">CreativeMind can fill the empty sections from your story. Your own cards stay as they are.</p>
            <Button size="sm" variant="secondary" loading={busy === "write"} onClick={() => void write()}>
              <Sparkles className="size-4" aria-hidden /> Fill from the story
            </Button>
          </div>
        ) : null}
        {saving ? (
          <p className="flex items-center gap-2.5 rounded-2xl bg-accent-softer px-3 py-2.5 text-[14px] text-ink">
            <Loader2 className="size-4 shrink-0 text-accent motion-safe:animate-spin" aria-hidden />
            Saving a copy{saving.total ? `: ${saving.done} of ${saving.total} files` : ""}. Keep this page open.
          </p>
        ) : null}
        {error ? <ErrorState title="That didn’t work" body={error} /> : null}
      </div>

      <nav aria-label="Sections" className="-mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 py-1.5 [scrollbar-width:none]">
        {([...BOOK_SECTIONS, "cuts"] as Tab[]).map((t) => {
          const n = t === "cuts" ? book.cuts.length : cards(t).length;
          const on = t === tab;
          return (
            <button key={t} type="button" aria-pressed={on} onClick={() => setTab(t)} className={cn(chipBase, "gap-1.5 font-medium", on ? "bg-[image:var(--gradient-primary)] text-white" : "bg-surface text-accent-ink shadow-[var(--shadow-card)] hover:bg-accent-softer")}>
              {t === "cuts" ? "Your cuts" : SECTION[t].many}
              <span className={on ? "text-white/85" : "text-ink-subtle"}>{n}</span>
            </button>
          );
        })}
      </nav>

      {tab === "cuts" ? (
        <Cuts bookId={book.id} cuts={book.cuts} onChange={reload} />
      ) : (
        <section aria-label={SECTION[tab].many} className="mt-2">
          <p className="mb-3 max-w-[65ch] text-[14px] text-ink-muted">{SECTION[tab].lead}</p>
          {shown.length ? (
            <ul className={cn("grid gap-3", SECTION[tab].media === "image" ? (tab === "shot" || tab === "character" ? "sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-2 lg:grid-cols-4") : "sm:grid-cols-2")}>
              {shown.map((c) => (
                <li key={c.id}>{SECTION[tab].media === "image" ? <PictureCard card={c} number={numbers.get(c.id)!} onOpen={() => setOpen(c.id)} /> : <SoundCard card={c} number={numbers.get(c.id)!} onOpen={() => setOpen(c.id)} />}</li>
              ))}
            </ul>
          ) : writing ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-44 rounded-2xl" />
              ))}
            </div>
          ) : null}
          {writing ? null : (
            <AddCard
              key={tab}
              section={tab}
              bookId={book.id}
              onAdded={async (id) => {
                await reload();
                setOpen(id);
              }}
            />
          )}
        </section>
      )}

      {current ? <CardSheet key={current.id} book={book} card={current} number={numbers.get(current.id)!} pictures={connected.pictures} onClose={() => setOpen(null)} onChange={reload} /> : null}
      {editing ? <DetailsSheet book={book} onClose={() => setEditing(false)} onSaved={reload} /> : null}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this reference book?"
        body="Its cards, pictures, clips and cuts are deleted for good. Creations you started from it stay."
        confirmLabel="Delete"
        destructive
        busy={busy === "delete"}
        onConfirm={() =>
          void act("delete", async () => {
            await api(`/api/v1/video-books/${book.id}`, { method: "DELETE" });
            router.push("/video-books");
            router.refresh();
          })
        }
      />
    </div>
  );
}

function CardNumber({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("rounded-full bg-surface/95 px-2 py-0.5 text-[12px] font-semibold tabular-nums text-accent-ink", className)}>{children}</span>;
}

const CARD_WASH: Partial<Record<BookSection, (typeof KIT.wash)[keyof typeof KIT.wash]>> = { character: KIT.wash.washRose, location: KIT.wash.washMint, prop: KIT.wash.washPeach, shot: KIT.wash.washLavender };

function PictureCard({ card, number, onOpen }: { card: BookCard; number: string; onOpen: () => void }) {
  const pic = masterOf(card);
  const making = card.media.some((m) => m.status === "making");
  const more = card.media.filter((m) => m.status === "ready").length - 1;
  return (
    <button type="button" onClick={onOpen} className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border-soft bg-surface text-left shadow-[var(--shadow-card)] hover:border-accent/50">
      <span className="relative block aspect-video w-full overflow-hidden bg-surface-muted">
        {pic?.thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={pic.thumb} alt="" width={640} height={360} loading="lazy" decoding="async" className="size-full object-cover" />
        ) : (
          <>
            <KitArt art={CARD_WASH[card.section] ?? KIT.wash.washCream} className="absolute inset-0 size-full object-cover" />
            <span aria-hidden className="absolute inset-0 grid place-items-center font-display text-[44px] italic text-ink/25">
              {(card.name.match(/\p{L}|\p{N}/u)?.[0] ?? "").toUpperCase()}
            </span>
          </>
        )}
        <CardNumber className="absolute left-2 top-2">{number}</CardNumber>
        {making || more > 0 || (pic && card.masterId === pic.id) ? (
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[12px] text-white">
            {making ? (
              "Making a picture…"
            ) : (
              <>
                {card.masterId === pic?.id ? <Star className="size-3 fill-current" aria-label="Master chosen" /> : null}
                {more > 0 ? `+${more}` : null}
              </>
            )}
          </span>
        ) : null}
      </span>
      <span className="block min-w-0 px-3 py-2.5">
        <span className="line-clamp-2 font-display text-[16px] leading-snug text-ink">{card.name}</span>
        {card.meta || card.seconds ? <span className="mt-0.5 line-clamp-2 text-[12.5px] text-ink-muted">{[card.seconds ? lengthLabel(card.seconds) : null, card.meta].filter(Boolean).join(" · ")}</span> : null}
      </span>
    </button>
  );
}

function SoundCard({ card, number, onOpen }: { card: BookCard; number: string; onOpen: () => void }) {
  const clips = card.media.filter((m) => m.status === "ready").length;
  return (
    <button type="button" onClick={onOpen} className="flex h-full w-full items-start gap-3 rounded-2xl border border-border-soft bg-[image:var(--gradient-card)] p-3 text-left shadow-[var(--shadow-card)] hover:border-accent/50">
      <CardNumber className="mt-0.5 bg-accent-soft">{number}</CardNumber>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[16px] leading-snug text-ink">{card.name}</span>
        {card.lines[0] ? <span className="mt-0.5 line-clamp-2 font-display text-[14px] italic text-ink-muted">“{card.lines[0]}”</span> : null}
        {card.meta || card.choice ? <span className="mt-0.5 block text-[12.5px] text-ink-muted">{[card.meta, card.choice].filter(Boolean).join(" · ")}</span> : null}
      </span>
      {clips ? (
        <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] text-ink-muted">
          <Volume2 className="size-4" aria-hidden /> {clips} {clips === 1 ? "clip" : "clips"}
        </span>
      ) : null}
    </button>
  );
}

function AddCard({ section, bookId, onAdded }: { section: BookSection; bookId: string; onAdded: (id: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const info = SECTION[section];
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return input.current?.focus();
    setBusy(true);
    setError(null);
    try {
      const { item } = await api<{ item: { id: string } }>(`/api/v1/video-books/${bookId}/items`, { method: "POST", json: { section, name } });
      setName("");
      await onAdded(item.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={add} className="mt-3 max-w-lg">
      <div className="flex gap-2">
        <Input ref={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} aria-label={`New ${info.one.toLowerCase()}`} placeholder={info.namePlaceholder} autoComplete="off" className="flex-1" />
        <Button type="submit" variant="secondary" loading={busy}>
          {busy ? null : <Plus className="size-4" aria-hidden />} Add
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
