import { ASPECT_LABEL, BOOK_SECTIONS, SECTION, cardNumbers, itemPrompt, lengthLabel, motionPrompt, usedItems, videoKind, videoLook, type VideoAspect } from "@wonder/creator-studio/video-book";
import { KIT, KitArt, cn } from "@wonder/ui";
import { masterOf, type BookCard, type VideoBook } from "@/lib/video-books/types";

/** The reference book as pages: a cover, then every section in order. Pictures load at once so none is missing in print. */
export function PrintBook({ book }: { book: VideoBook }) {
  const numbers = cardNumbers(book.items);
  const sections = BOOK_SECTIONS.map((s) => ({ key: s, info: SECTION[s], cards: book.items.filter((i) => i.section === s) })).filter((s) => s.cards.length);
  const cover = book.items.filter((i) => i.section === "shot").map(masterOf).find(Boolean) ?? book.items.map(masterOf).find(Boolean) ?? null;
  return (
    <article className="book-print overflow-hidden rounded-3xl bg-[#fffdf9] text-ink shadow-[var(--shadow-card)]">
      <header className="book-cover relative isolate flex min-h-[420px] flex-col justify-end overflow-hidden p-6 sm:p-10">
        {cover?.src ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover.src} alt="" width={1600} height={900} className="absolute inset-0 -z-10 size-full object-cover" />
            <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/40 to-black/10" />
          </>
        ) : (
          <>
            <KitArt art={KIT.wash.washLavender} priority className="absolute inset-0 -z-10 size-full object-cover" />
            <KitArt art={KIT.painted.flowerBranch} sizes="24rem" priority className="absolute -right-6 -top-6 -z-10 h-[70%] w-auto" />
          </>
        )}
        <p className={cn("text-[14px]", cover?.src ? "text-white/90" : "text-ink-muted")}>Reference book</p>
        <h1 className={cn("mt-1 max-w-[16ch] text-balance font-display text-[40px] leading-[1.05] sm:text-[60px]", cover?.src ? "text-white" : "text-ink")}>{book.title}</h1>
        <p className={cn("mt-3 text-[14px]", cover?.src ? "text-white/90" : "text-ink-muted")}>
          {[videoKind(book.kind).label, lengthLabel(book.durationS), ASPECT_LABEL[book.aspect as VideoAspect], videoLook(book.look).label, book.language].filter(Boolean).join(" · ")}
        </p>
      </header>
      {book.story || book.lookNotes ? (
        <section className="book-section px-6 pt-8 sm:px-10">
          <h2 className="font-display text-[28px]">The story</h2>
          {book.story ? <p className="mt-2 max-w-[70ch] whitespace-pre-line text-[14px] leading-relaxed">{book.story}</p> : null}
          {book.lookNotes ? <p className="mt-3 max-w-[70ch] text-[14px] leading-relaxed text-ink-muted">The look: {book.lookNotes}</p> : null}
        </section>
      ) : null}
      {sections.map((s) => (
        <section key={s.key} className="book-section px-6 pt-10 last:pb-10 sm:px-10">
          <h2 className="font-display text-[28px]">{s.info.many}</h2>
          <div className="mt-3 divide-y divide-border-soft border-t border-border-soft">
            {s.cards.map((c) => (
              <PrintCard key={c.id} card={c} number={numbers.get(c.id)!} book={book} />
            ))}
          </div>
        </section>
      ))}
    </article>
  );
}

function PrintCard({ card, number, book }: { card: BookCard; number: string; book: VideoBook }) {
  const master = masterOf(card);
  const pics = card.media.filter((m) => m.kind === "image" && m.status === "ready");
  const rest = pics.filter((m) => m.id !== master?.id).slice(0, 5);
  const clips = card.media.filter((m) => m.kind !== "image" && m.status === "ready");
  const uses = usedItems(card.uses, book.items);
  return (
    <div className={cn("book-card grid gap-4 py-5", master && "sm:grid-cols-[2fr_3fr] print:grid-cols-[2fr_3fr]")}>
      {master ? (
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={master.src ?? undefined} alt={card.name} width={800} height={600} className="h-auto w-full rounded-xl" />
          {rest.length ? (
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {rest.map((m) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={m.id} src={m.thumb ?? undefined} alt={m.name} width={200} height={150} className="aspect-[4/3] w-full rounded-lg object-cover" />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="min-w-0 text-[13.5px] leading-relaxed">
        <h3 className="font-display text-[20px] leading-snug">
          <span className="mr-2 font-sans text-[13px] font-semibold text-accent-ink">{number}</span>
          {card.name}
        </h3>
        {card.meta || card.seconds ? <p className="text-ink-muted">{[card.seconds ? lengthLabel(card.seconds) : null, card.meta].filter(Boolean).join(" · ")}</p> : null}
        {card.about ? <p className="mt-2">{card.about}</p> : null}
        {card.lines.map((l, i) => (
          <p key={i} className="mt-1.5 font-display text-[17px] italic">
            “{l}”
          </p>
        ))}
        {uses.length ? <p className="mt-2 text-ink-muted">In it: {uses.map((u) => u.name).join(", ")}</p> : null}
        {card.choice ? <p className="mt-2">Direction: {card.choice}</p> : null}
        {clips.length ? <p className="mt-2 text-ink-muted">Clips: {clips.map((m) => m.name || "untitled").join(", ")}</p> : null}
        {card.link ? (
          <p className="mt-2 break-all">
            <a href={card.link} target="_blank" rel="noreferrer noopener" className="text-accent-ink underline underline-offset-2">
              {card.link}
            </a>
          </p>
        ) : null}
        {card.notes ? <p className="mt-2 whitespace-pre-line">{card.notes}</p> : null}
      </div>
      {/* Prompts run the full width: a real one is long, and beside the picture it would fill the page. */}
      <div className="col-span-full space-y-1.5 leading-relaxed">
        <p className="rounded-xl bg-accent-softer px-3 py-2 text-[12.5px] text-ink-muted">
          <span className="font-medium text-ink">Prompt: </span>
          {itemPrompt(book, card, book.items)}
        </p>
        {card.section === "shot" ? (
          <p className="rounded-xl bg-accent-softer px-3 py-2 text-[12.5px] text-ink-muted">
            <span className="font-medium text-ink">Video prompt: </span>
            {motionPrompt(book, card, book.items)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
