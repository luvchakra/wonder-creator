"use client";
import { SECTION, cardNumbers, itemPrompt, motionPrompt, type BookItemWords } from "@wonder/creator-studio/video-book";
import { Button, ChoiceChip, ConfirmDialog, Dialog, DialogContent, Field, IconButton, Input, Textarea, cn } from "@wonder/ui";
import { ArrowLeft, ArrowRight, ImagePlus, Loader2, Play, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { autosaveLine, useAutosave } from "@/lib/use-autosave";
import { masterOf, type BookCard, type VideoBook } from "@/lib/video-books/types";
import { MEDIA_MAX_MB } from "@/lib/video-books/upload";
import { CopyButton } from "./copy-button";
import { FileDrop } from "./file-drop";
import { playSketch, SKETCH_LABEL } from "./sketch";

/** What the creator types, as the card saves it. */
const wordsOf = (c: BookCard) => ({ name: c.name, meta: c.meta, about: c.about, description: c.description, lines: c.lines, choice: c.choice, seconds: c.seconds, uses: c.uses, notes: c.notes, link: c.link });

/** One card: its references first, then the prompt, then the words. Words save themselves. */
export function CardSheet({ book, card, number, pictures, onClose, onChange }: { book: VideoBook; card: BookCard; number: string; pictures: boolean; onClose: () => void; onChange: () => Promise<void> }) {
  const info = SECTION[card.section];
  const [v, setV] = useState(() => wordsOf(card));
  const [lines, setLines] = useState(card.lines.join("\n"));
  const [seconds, setSeconds] = useState(card.seconds ? String(card.seconds) : "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [initial] = useState(() => wordsOf(card));

  const url = `/api/v1/video-book-items/${card.id}`;
  // A name can't be blank: while it is being retyped, the last good one is kept.
  const value = { ...v, name: v.name.trim() || card.name };
  const { state, flush } = useAutosave({
    value,
    saved: initial,
    send: async (x) => {
      await api(url, { method: "PATCH", json: x });
      await onChange();
    },
    leave: (x) => ({ url, method: "PATCH", json: x }),
  });

  const run = async (key: string, task: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await task();
      await onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const seen = info.media === "image";
  const live: BookItemWords = { ...card, ...value };
  const all = book.items.map((i) => (i.id === card.id ? live : i));
  const prompt = itemPrompt(book, live, all);
  const master = masterOf(card);
  const making = card.media.some((m) => m.status === "making");
  const failed = !making && card.media.some((m) => m.status === "failed");
  const ready = card.media.filter((m) => m.status === "ready");
  const siblings = book.items.filter((i) => i.section === card.section);
  const at = siblings.findIndex((i) => i.id === card.id);
  const numbers = cardNumbers(book.items);
  const id = (k: string) => `card-${k}`;
  const describable = !!(v.description.trim() || v.about.trim());

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (o) return;
        void flush();
        onClose();
      }}
    >
      <DialogContent title={`${number} · ${card.name}`} wide className="max-h-[94dvh]">
        <div className="space-y-5 pb-2">
          <section aria-label="References" className="space-y-2.5">
            {seen && ready.length ? (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {ready.map((m) => {
                  const isMaster = m.id === master?.id;
                  return (
                    <li key={m.id} className={cn("relative overflow-hidden rounded-2xl bg-surface-muted", isMaster && ready.length > 1 && "ring-2 ring-accent")}>
                      <a href={m.src ?? undefined} target="_blank" rel="noreferrer" aria-label={`Open ${m.name || "picture"} full size`} className="block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={m.thumb ?? undefined} alt={m.name} width={640} height={480} loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
                      </a>
                      <div className="flex items-center justify-between pl-2.5">
                        <span className="truncate text-[12px] text-ink-muted">{isMaster && ready.length > 1 ? "Master" : m.generated ? "Made here" : "Yours"}</span>
                        <span className="flex">
                          {ready.length > 1 ? (
                            <IconButton label={isMaster ? "This is the master" : "Make this the master"} aria-pressed={isMaster} disabled={!!busy} onClick={() => void run("master", () => api(url, { method: "PATCH", json: { masterId: m.id } }))}>
                              <Star className={cn("size-4", isMaster && "fill-accent text-accent")} aria-hidden />
                            </IconButton>
                          ) : null}
                          <IconButton label="Remove this picture" disabled={!!busy} onClick={() => void run("media", () => api(`/api/v1/video-book-media/${m.id}`, { method: "DELETE" }))}>
                            <Trash2 className="size-4" aria-hidden />
                          </IconButton>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {!seen && ready.length ? (
              <ul className="space-y-2">
                {ready.map((m) => (
                  <li key={m.id} className="rounded-2xl bg-surface-muted p-2.5">
                    <span className="block truncate text-[13px] text-ink-muted">{m.name || "Clip"}</span>
                    <div className="mt-1 flex items-center gap-1">
                      {/* An audio player plays a short video's sound as well. */}
                      <audio controls preload="none" src={m.src ?? undefined} className="h-10 min-w-0 flex-1" />
                      <IconButton label={`Remove ${m.name || "this clip"}`} disabled={!!busy} onClick={() => void run("media", () => api(`/api/v1/video-book-media/${m.id}`, { method: "DELETE" }))}>
                        <Trash2 className="size-4" aria-hidden />
                      </IconButton>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
            {making ? (
              <p role="status" className="flex items-center gap-2 text-[13.5px] text-ink-muted">
                <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> Making a picture. You can close this and carry on.
              </p>
            ) : null}
            {failed ? <p className="text-[13.5px] text-danger">The last picture couldn’t be made. Change the description or try again.</p> : null}
            <FileDrop bookId={book.id} itemId={card.id} accept={seen ? "image/*" : "audio/*,video/*"} label={seen ? "Add pictures" : `Add a recording or a short video (up to ${MEDIA_MAX_MB} MB)`} onDone={onChange} />
            <p className="text-[13px] text-ink-muted">Helpful here: {card.needs || info.needs}</p>
            {seen ? (
              pictures ? (
                <Button
                  size="sm"
                  variant="soft"
                  loading={busy === "picture"}
                  disabled={making || !describable}
                  onClick={() =>
                    void run("picture", async () => {
                      await flush(); // the picture is made from what is on the card now
                      await api(`${url}/picture`, { method: "POST" });
                    })
                  }
                >
                  <ImagePlus className="size-4" aria-hidden /> {ready.length ? "Make another picture" : "Make a picture"}
                </Button>
              ) : (
                <p className="text-[13px] text-ink-muted">Image generation isn’t connected. Copy the prompt into any picture tool and add the result here.</p>
              )
            ) : card.sketch ? (
              <Button size="sm" variant="soft" onClick={() => playSketch(card.sketch!)}>
                <Play className="size-4" aria-hidden /> Play a rough {SKETCH_LABEL[card.sketch]}
              </Button>
            ) : null}
          </section>

          <section aria-label="Prompt" className="rounded-2xl bg-accent-softer p-3">
            <p className="line-clamp-4 text-[13px] leading-relaxed text-ink-muted">{prompt}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <CopyButton text={prompt} label={card.section === "shot" ? "Copy frame prompt" : "Copy prompt"} />
              {card.section === "shot" ? <CopyButton text={motionPrompt(book, live, all)} label="Copy video prompt" /> : null}
            </div>
          </section>

          {card.options.length ? (
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-ink">Direction</legend>
              <div className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft">
                {card.options.map((o) => (
                  <label key={o.name} className={cn("flex min-h-12 cursor-pointer items-start gap-2.5 px-3 py-2", v.choice === o.name && "bg-accent-softer")}>
                    <input type="radio" name="direction" checked={v.choice === o.name} onChange={() => setV({ ...v, choice: o.name })} className="mt-1 size-4 accent-[var(--color-accent)]" />
                    <span className="text-[14px] text-ink">
                      {o.name}
                      {o.hint ? <span className="block text-[12.5px] text-ink-muted">{o.hint}</span> : null}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          <section aria-label="Words" className="space-y-3.5">
            <Field label="Name" htmlFor={id("name")}>
              <Input id={id("name")} value={v.name} maxLength={120} placeholder={info.namePlaceholder} onChange={(e) => setV({ ...v, name: e.target.value })} onBlur={() => void flush()} />
            </Field>
            <div className={cn("grid gap-3", card.section === "shot" && "sm:grid-cols-[1fr_8rem]")}>
              <Field label={card.section === "shot" ? "Camera" : card.section === "sound" ? "When it’s heard" : "In a few words"} htmlFor={id("meta")}>
                <Input id={id("meta")} value={v.meta} maxLength={160} placeholder={info.metaPlaceholder} onChange={(e) => setV({ ...v, meta: e.target.value })} onBlur={() => void flush()} />
              </Field>
              {card.section === "shot" ? (
                <Field label="Seconds" htmlFor={id("seconds")}>
                  <Input
                    id={id("seconds")}
                    type="number"
                    inputMode="decimal"
                    min={0.25}
                    max={600}
                    step={0.25}
                    value={seconds}
                    onChange={(e) => {
                      setSeconds(e.target.value);
                      const n = Number(e.target.value);
                      setV({ ...v, seconds: n > 0 && n <= 600 ? n : null });
                    }}
                    onBlur={() => void flush()}
                  />
                </Field>
              ) : null}
            </div>
            {card.section === "voice" ? (
              <Field label="Lines" htmlFor={id("lines")} hint="One on each row, exactly as spoken.">
                <Textarea
                  id={id("lines")}
                  value={lines}
                  onChange={(e) => {
                    setLines(e.target.value);
                    setV({ ...v, lines: e.target.value.split("\n").map((l) => l.trim().slice(0, 500)).filter(Boolean).slice(0, 20) });
                  }}
                  onBlur={() => void flush()}
                />
              </Field>
            ) : null}
            <Field label={info.descriptionLabel} htmlFor={id("description")}>
              <Textarea id={id("description")} value={v.description} rows={4} maxLength={2000} onChange={(e) => setV({ ...v, description: e.target.value })} onBlur={() => void flush()} />
            </Field>
            <Field label={info.aboutLabel} htmlFor={id("about")}>
              <Textarea id={id("about")} value={v.about} rows={2} maxLength={1000} className="min-h-16" onChange={(e) => setV({ ...v, about: e.target.value })} onBlur={() => void flush()} />
            </Field>
            {card.section === "shot" ? <Uses book={book} numbers={numbers} value={v.uses} onChange={(uses) => setV({ ...v, uses })} /> : null}
            <Field label="Notes" htmlFor={id("notes")}>
              <Textarea id={id("notes")} value={v.notes} rows={2} maxLength={4000} className="min-h-16" onChange={(e) => setV({ ...v, notes: e.target.value })} onBlur={() => void flush()} />
            </Field>
            <LinkField value={v.link} onChange={(link) => setV({ ...v, link })} />
          </section>

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex items-center gap-1 border-t border-border-soft pt-2">
            <span role="status" className="min-w-0 flex-1 text-[13px] text-ink-muted">
              {autosaveLine(state)}
            </span>
            <IconButton label="Move earlier" disabled={at <= 0 || !!busy} onClick={() => void run("move", () => api(url, { method: "PATCH", json: { move: "up" } }))}>
              <ArrowLeft className="size-4" aria-hidden />
            </IconButton>
            <IconButton label="Move later" disabled={at >= siblings.length - 1 || !!busy} onClick={() => void run("move", () => api(url, { method: "PATCH", json: { move: "down" } }))}>
              <ArrowRight className="size-4" aria-hidden />
            </IconButton>
            <IconButton label="Delete this card" onClick={() => setRemoving(true)}>
              <Trash2 className="size-4" aria-hidden />
            </IconButton>
          </div>
        </div>
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          title={`Delete ${card.name}?`}
          body="The card and its files are deleted for good."
          confirmLabel="Delete"
          destructive
          busy={busy === "delete"}
          onConfirm={() =>
            void run("delete", async () => {
              await api(url, { method: "DELETE" });
              onClose();
            })
          }
        />
      </DialogContent>
    </Dialog>
  );
}

function Uses({ book, numbers, value, onChange }: { book: VideoBook; numbers: Map<string, string>; value: string[]; onChange: (v: string[]) => void }) {
  const choices = book.items.filter((i) => i.section === "character" || i.section === "location" || i.section === "prop");
  if (!choices.length) return null;
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink">Who and what is in it</legend>
      <p className="mb-2 text-[13px] text-ink-muted">Their descriptions go into the prompt, and their master pictures keep faces and places the same.</p>
      <div className="flex flex-wrap gap-1.5">
        {choices.map((c) => {
          const on = value.includes(c.id);
          return (
            <ChoiceChip key={c.id} selected={on} disabled={!on && value.length >= 20} onToggle={() => onChange(on ? value.filter((x) => x !== c.id) : [...value, c.id])} className="px-3 text-[13px]">
              {numbers.get(c.id)} {c.name}
            </ChoiceChip>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Only a full web address is kept; anything else waits, with a word about why. */
function LinkField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  const ok = (s: string) => !s.trim() || /^https?:\/\/\S+$/i.test(s.trim());
  const [checked, setChecked] = useState(false);
  return (
    <Field label="Link to a reference" htmlFor="card-link" error={checked && !ok(text) ? "Paste a full link, starting with https://" : null}>
      <Input
        id="card-link"
        type="url"
        inputMode="url"
        value={text}
        maxLength={1000}
        placeholder="https://"
        onChange={(e) => {
          setText(e.target.value);
          if (ok(e.target.value)) onChange(e.target.value.trim());
        }}
        onBlur={() => setChecked(true)}
      />
    </Field>
  );
}
