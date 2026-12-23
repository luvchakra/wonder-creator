"use client";
import { ASPECT_LABEL, VIDEO_ASPECTS, VIDEO_LOOKS, lengthLabel } from "@wonder/creator-studio/video-book";
import { Button, Dialog, DialogContent, Field, Input, Select, Textarea } from "@wonder/ui";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import type { VideoBook } from "@/lib/video-books/types";

/** The book's own details. The look and shape feed every prompt, so a change here changes them all. */
export function DetailsSheet({ book, onClose, onSaved }: { book: VideoBook; onClose: () => void; onSaved: () => Promise<void> }) {
  const [v, setV] = useState({ title: book.title, story: book.story, look: book.look, lookNotes: book.lookNotes, language: book.language, durationS: book.durationS, aspect: book.aspect });
  const [length, setLength] = useState(String(book.durationS));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/v1/video-books/${book.id}`, { method: "PATCH", json: { ...v, durationS: Math.round(Number(length)) || 0 } });
      await onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Story and details" wide>
        <form onSubmit={save} className="space-y-4">
          <Field label="Title" htmlFor="vd-title">
            <Input id="vd-title" value={v.title} maxLength={120} onChange={(e) => setV({ ...v, title: e.target.value })} />
          </Field>
          <Field label="The story" htmlFor="vd-story">
            <Textarea id="vd-story" value={v.story} rows={7} maxLength={20_000} onChange={(e) => setV({ ...v, story: e.target.value })} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Look" htmlFor="vd-look">
              <Select id="vd-look" value={v.look} onChange={(e) => setV({ ...v, look: e.target.value })}>
                {VIDEO_LOOKS.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Shape" htmlFor="vd-aspect">
              <Select id="vd-aspect" value={v.aspect} onChange={(e) => setV({ ...v, aspect: e.target.value })}>
                {VIDEO_ASPECTS.map((a) => (
                  <option key={a} value={a}>
                    {ASPECT_LABEL[a]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Length in seconds" htmlFor="vd-length" hint={Number(length) > 59 ? lengthLabel(Number(length)) : undefined}>
              <Input id="vd-length" type="number" inputMode="numeric" min={5} max={7200} value={length} onChange={(e) => setLength(e.target.value)} />
            </Field>
            <Field label="Spoken language" htmlFor="vd-language">
              <Input id="vd-language" value={v.language} maxLength={60} placeholder="Same as the story" onChange={(e) => setV({ ...v, language: e.target.value })} />
            </Field>
          </div>
          <Field label="More about the look" htmlFor="vd-notes" hint="Added to every picture prompt.">
            <Input id="vd-notes" value={v.lookNotes} maxLength={400} placeholder="e.g. Cold blue nights, warm orange fire" onChange={(e) => setV({ ...v, lookNotes: e.target.value })} />
          </Field>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" loading={busy}>
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
