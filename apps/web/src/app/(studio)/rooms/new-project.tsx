"use client";
import { Button, Dialog, DialogContent, Field, Input, Textarea, KIT } from "@wonder/ui";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CommunityPrivacy } from "@wonder/creator-community/shared";
import { PrivacyChoice } from "@/components/community/community-actions";
import { api, errorMessage } from "@/lib/client";
import { PART_TEMPLATES, type PartTemplateKey } from "@wonder/creator-projects/parts-options";

/** Start a Creative Room: a name, what it's about, who can find it (Private unless they say so), then open it. */
export function NewProjectButton({ initialOpen = false, canOpen }: { initialOpen?: boolean; canOpen: boolean }) {
  const router = useRouter();
  // Opened straight from Make a new Creation › Collaborate with others (owner, 4 Oct 2026).
  const [open, setOpen] = useState(initialOpen);
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [privacy, setPrivacy] = useState<CommunityPrivacy>("private");
  // A template lays out the parts of the Room (docs/creative-room-parts.md): Lyrics · Tune · Voice for a song.
  const [template, setTemplate] = useState<PartTemplateKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        onClick={() => {
          setTitle("");
          setBrief("");
          setPrivacy("private");
          setTemplate(null);
          setError(null);
          setOpen(true);
        }}
      >
        <Plus className="size-4" aria-hidden /> New Creative Room
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent art={KIT.painted.flowerBranch} title="New Creative Room" description="A Creative Room points to your work; nothing is moved or copied into it.">
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                const r = await api<{ project: { id: string } }>("/api/v1/projects", { method: "POST", json: { title, brief, status: "active", ...(canOpen ? { privacy } : {}), ...(template ? { template } : {}) } });
                router.push(`/rooms/${r.project.id}`);
              } catch (err) {
                setError(errorMessage(err));
                setBusy(false);
              }
            }}
          >
            <Field label="Name" htmlFor="project-title">
              <Input id="project-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required autoFocus placeholder="A Life in Moments" />
            </Field>
            <Field label="Brief" htmlFor="project-brief" hint="Optional. What is it, and what should it feel like? CreativeMind uses this when you create inside the Creative Room.">
              <Textarea id="project-brief" value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={5000} className="min-h-28" />
            </Field>
            <fieldset>
              <legend className="text-sm font-medium text-ink">Making it together?</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {[{ key: null, label: "Just a Room", hint: "Add parts later, or none" }, ...(Object.keys(PART_TEMPLATES) as PartTemplateKey[]).map((k) => ({ key: k as PartTemplateKey | null, label: PART_TEMPLATES[k].label as string, hint: PART_TEMPLATES[k].hint as string }))].map((o) => (
                  <label key={o.label} className="inline-flex min-h-11 cursor-pointer flex-col justify-center rounded-2xl border border-border px-3.5 py-1.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                    <span className="flex items-center gap-2 text-sm text-ink">
                      <input type="radio" name="project-template" checked={template === o.key} onChange={() => setTemplate(o.key)} className="accent-[var(--color-accent)]" />
                      {o.label}
                    </span>
                    <span className="pl-5 text-[12px] text-ink-muted">{o.hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {canOpen ? <PrivacyChoice value={privacy} onChange={setPrivacy} /> : null}
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={!title.trim()}>
                Create Creative Room
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
