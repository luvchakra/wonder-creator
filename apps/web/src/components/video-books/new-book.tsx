"use client";
import type { BookStart } from "@wonder/creator-brain";
import { VIDEO_KINDS, VIDEO_LOOKS, lengthLabel, videoKind, type VideoKind, type VideoLook } from "@wonder/creator-studio/video-book";
import { Button, Field, Input, Select, Textarea, cn } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 300, 600];

/** Starting a reference book: what it is, its name, the story and who is in it. Everything can be changed later. */
export function NewBook({ writing, initial, onCancel }: { /** CreativeMind is connected and can write the cards. */ writing: boolean; /** Filled in from a trending script, for the creator to change. */ initial?: BookStart | null; onCancel?: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState<VideoKind>(initial?.kind ?? "teaser");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [story, setStory] = useState(initial?.story ?? "");
  const [characters, setCharacters] = useState("");
  const [look, setLook] = useState<VideoLook>("film");
  const [language, setLanguage] = useState("");
  const [seconds, setSeconds] = useState<number>(initial?.durationS ?? videoKind("teaser").seconds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("Give it a title.");
    setBusy(true);
    setError(null);
    try {
      const { book } = await api<{ book: { id: string } }>("/api/v1/video-books", { method: "POST", json: { kind, title, story, characters, look, language, durationS: seconds } });
      router.push(`/video-books/${book.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={start} className="space-y-4 rounded-2xl border border-border-soft bg-[image:var(--gradient-card)] p-3 shadow-[var(--shadow-card)] sm:p-4">
      {initial ? <p className="text-[13px] text-ink-muted">Your script is filled in below. Change anything you like; nothing is made until you choose “Make my reference book”.</p> : null}
      <fieldset>
        <legend className="font-display text-[18px] text-ink">What are you making?</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {VIDEO_KINDS.map((k) => (
            <label key={k.key} className={cn("flex min-h-14 cursor-pointer flex-col justify-center rounded-2xl border px-3 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent", kind === k.key ? "border-accent bg-accent-soft" : "border-border-soft bg-surface hover:bg-accent-softer")}>
              <input
                type="radio"
                name="video-kind"
                value={k.key}
                checked={kind === k.key}
                onChange={() => {
                  setKind(k.key);
                  setSeconds(k.seconds);
                }}
                className="sr-only"
              />
              <span className={cn("text-[13.5px] font-medium", kind === k.key ? "text-accent-ink" : "text-ink")}>{k.label}</span>
              <span className="text-[12px] leading-snug text-ink-muted">{k.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Title" htmlFor="vb-title">
        <Input id="vb-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoComplete="off" />
      </Field>
      <Field label="The story" htmlFor="vb-story" hint={writing ? "A few lines are enough. Your cards are written from this." : "CreativeMind isn’t connected, so you’ll add the cards yourself. The story is kept with them."}>
        <Textarea id="vb-story" value={story} onChange={(e) => setStory(e.target.value)} maxLength={20_000} rows={4} placeholder="What happens, or paste your script" aria-describedby="vb-story-hint" />
      </Field>
      <Field label="Your characters" htmlFor="vb-cast" hint="One on each line: a name, then anything you know about them.">
        <Textarea id="vb-cast" value={characters} onChange={(e) => setCharacters(e.target.value)} maxLength={4000} rows={3} placeholder={"Lena, 34, keeps the lighthouse\nOtto, her neighbour, 70"} aria-describedby="vb-cast-hint" />
      </Field>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 [&>:last-child]:col-span-2 sm:[&>:last-child]:col-span-1">
        <Field label="Look" htmlFor="vb-look">
          <Select id="vb-look" value={look} onChange={(e) => setLook(e.target.value as VideoLook)}>
            {VIDEO_LOOKS.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Length" htmlFor="vb-length">
          <Select id="vb-length" value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
            {LENGTHS.map((s) => (
              <option key={s} value={s}>
                {lengthLabel(s)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Spoken language" htmlFor="vb-language">
          <Input id="vb-language" value={language} onChange={(e) => setLanguage(e.target.value)} maxLength={60} placeholder="Same as the story" />
        </Field>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <Button type="submit" loading={busy}>
          Make my reference book
        </Button>
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
