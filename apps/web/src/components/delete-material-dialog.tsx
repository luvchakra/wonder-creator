"use client";
import { cn, ConfirmDialog } from "@wonder/ui";
import { useEffect, useId, useState } from "react";
import { api } from "@/lib/client";

/** What happens on published pages that show it: they keep it, or it comes off them too. */
export type OnPages = "keep" | "remove";
interface Uses {
  pages: Array<{ workId: string; title: string; comesDown: boolean; onSlides: boolean }>;
  moments: number;
}

export const deleteMaterialPath = (id: string, onPages?: OnPages) => `/api/v1/materials/${id}?confirm=true${onPages ? `&pages=${onPages}` : ""}`;

const named = (titles: string[]) => {
  const [first, second] = titles.map((t) => `“${t.trim() || "Untitled"}”`);
  if (titles.length === 1) return first!;
  return titles.length === 2 ? `${first} and ${second}` : `${first} and ${titles.length - 1} more`;
};

/**
 * Asks before deleting a Material, and says where it shows publicly (docs/creator-publish.md › Deleting something a page
 * shows). When a published page shows it, the creator chooses what happens there; the server refuses until they have.
 */
export function DeleteMaterialDialog({ materialId, onClose, title, body, confirmLabel = "Delete", busy, error, onConfirm }: { materialId: string | null; onClose: () => void; title: string; body: string; confirmLabel?: string; busy: boolean; error?: string | null; onConfirm: (onPages?: OnPages) => void }) {
  const group = useId();
  // Null while it's being looked up; "unknown" when that failed (the server still refuses to break a page).
  const [uses, setUses] = useState<Uses | "unknown" | null>(null);
  const [choice, setChoice] = useState<OnPages | null>(null);

  useEffect(() => {
    if (!materialId) return;
    let here = true;
    api<Uses>(`/api/v1/materials/${materialId}/pages`).then(
      (u) => here && setUses(u),
      () => here && setUses("unknown"),
    );
    return () => {
      here = false;
      // A fresh question each time it opens.
      setUses(null);
      setChoice(null);
    };
  }, [materialId]);

  const known = uses && uses !== "unknown" ? uses : null;
  const pages = known?.pages ?? [];
  const many = pages.length > 1;
  const down = pages.filter((p) => p.comesDown);
  const options: Array<{ value: OnPages; label: string; hint: string }> = [
    { value: "keep", label: many ? "Keep it on those pages" : "Keep it on the page", hint: pages.length && pages.every((p) => p.onSlides) ? `Visitors go on seeing it until you change the slide it’s on, or take ${many ? "a page" : "the page"} down.` : `Visitors go on seeing it until you next update ${many ? "a page" : "the page"} or take it down.` },
    {
      value: "remove",
      label: many ? "Take it off those pages too" : "Take it off the page too",
      hint: down.length ? `Visitors stop seeing it. ${named(down.map((p) => p.title))} would have nothing left to show, so ${down.length === 1 ? "that page comes" : "those pages come"} down.` : pages.some((p) => p.onSlides) ? "Visitors stop seeing it, and it comes off your Carousel’s slides. Their words stay." : "Visitors stop seeing it. The rest of the page stays.",
    },
  ];

  return (
    <ConfirmDialog
      open={!!materialId}
      onOpenChange={(o) => !o && onClose()}
      destructive
      busy={busy || (!!materialId && uses === null)}
      disabled={pages.length > 0 && !choice}
      title={title}
      body={body}
      confirmLabel={confirmLabel}
      onConfirm={() => onConfirm(pages.length ? (choice ?? undefined) : undefined)}
    >
      {pages.length ? (
        <fieldset className="mt-4">
          <legend className="text-[14px] font-medium text-ink">
            It’s on your published {many ? "pages" : "page"} {named(pages.map((p) => p.title))}.
          </legend>
          <div className="mt-2 divide-y divide-border-soft overflow-hidden rounded-xl border border-border-soft">
            {options.map((o) => (
              <label key={o.value} className={cn("flex min-h-12 cursor-pointer items-start gap-2.5 px-3 py-2", choice === o.value ? "bg-accent-soft/60" : "hover:bg-surface-muted")}>
                <input type="radio" name={group} value={o.value} checked={choice === o.value} onChange={() => setChoice(o.value)} className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" />
                <span className="min-w-0">
                  <span className="block text-[14px] font-medium text-ink">{o.label}</span>
                  <span className="block text-[12.5px] leading-snug text-ink-muted">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {known?.moments ? (
        <p className="mt-3 text-[13px] text-ink-muted">
          {known.moments === 1 ? "The Moment on your Creator Page that shows it keeps" : `The ${known.moments} Moments on your Creator Page that show it keep`} only {known.moments === 1 ? "its" : "their"} words.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
