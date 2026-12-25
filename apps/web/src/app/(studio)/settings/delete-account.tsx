"use client";
import type { SharedSpace } from "@wonder/creator-projects";
import { Button, Dialog, DialogContent, Field, Input } from "@wonder/ui";
import { useEffect, useState } from "react";
import { stepUpErrorMessage, useStepUp } from "@/components/step-up";
import { useViewerId } from "@/components/viewer";
import { api, errorMessage } from "@/lib/client";
import { forgetAllRecordings } from "@/lib/kept-recordings";

const DELETE = "delete";
const ROLE = { admin: " (moderator)", member: "", part: " (on one part)" } as const;

/**
 * Delete my account. A Creative Room or Community that other people are in needs a choice first: hand it to one of
 * them, or delete it for everyone. Nothing is chosen for the owner.
 */
export function DeleteAccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Delete your account" description="This permanently deletes your profile, materials, Creations, memories and conversations. It can't be undone.">
        <DeleteForm onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function DeleteForm({ onCancel }: { onCancel: () => void }) {
  const viewerId = useViewerId();
  const [spaces, setSpaces] = useState<SharedSpace[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const stepUp = useStepUp();

  useEffect(() => {
    let live = true;
    api<{ spaces: SharedSpace[] }>("/api/v1/account/shared-spaces").then(
      (r) => live && setSpaces(r.spaces),
      (e) => live && setLoadError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [tries]);

  if (loadError)
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-danger">
          We couldn&apos;t check whether you share any Creative Rooms or Communities. {loadError}
        </p>
        <Button
          variant="secondary"
          onClick={() => {
            setLoadError(null);
            setTries((n) => n + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  if (!spaces)
    return (
      <p role="status" className="py-6 text-sm text-ink-muted">
        Checking your Creative Rooms and Communities…
      </p>
    );

  const decided = spaces.every((s) => choice[s.id]);
  return (
    <>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const choices = spaces.map((s) => ({ id: s.id, to: choice[s.id] === DELETE ? null : choice[s.id] }));
            await stepUp.run((password) => api("/api/v1/account/delete", { method: "POST", json: { password, confirm, spaces: choices } }));
            // Recordings still waiting on this device go with the account.
            await forgetAllRecordings(viewerId);
            // Account is gone: full reload so no signed-in state survives.
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            window.location.href = "/sign-up";
          } catch (err) {
            setError(stepUpErrorMessage(err));
            setBusy(false);
          }
        }}
      >
        {spaces.length ? (
          <section aria-labelledby="del-spaces" className="space-y-2">
            <h3 id="del-spaces" className="text-sm font-medium text-ink">
              Other people are in {spaces.length === 1 ? "this one" : "these"}. What should happen?
            </h3>
            <ul className="divide-y divide-border-soft rounded-xl border border-border-soft">
              {spaces.map((s) => (
                <li key={s.id} className="space-y-1.5 px-3 py-2">
                  <label htmlFor={`del-space-${s.id}`} className="block text-sm">
                    <span className="block text-ink [overflow-wrap:anywhere]">{s.title}</span>
                    <span className="text-[13px] text-ink-muted">
                      {s.community ? "Community" : "Creative Room"} · {s.peopleCount} other {s.peopleCount === 1 ? "person" : "people"}
                    </span>
                  </label>
                  <select
                    id={`del-space-${s.id}`}
                    required
                    value={choice[s.id] ?? ""}
                    onChange={(e) => setChoice((c) => ({ ...c, [s.id]: e.target.value }))}
                    className="h-11 w-full rounded-xl border border-border-soft bg-surface px-3 text-[14px]"
                  >
                    <option value="" disabled>
                      Choose…
                    </option>
                    <optgroup label="Hand it over to">
                      {s.people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.handle ? ` @${p.handle}` : ""}
                          {ROLE[p.access]}
                        </option>
                      ))}
                    </optgroup>
                    <option value={DELETE}>Delete it for everyone</option>
                  </select>
                </li>
              ))}
            </ul>
            <p className="text-[13px] text-ink-muted">Whoever you choose becomes the owner straight away. Your own Creations, topics and posts there are still deleted, with the replies to your topics.</p>
          </section>
        ) : null}
        <Field label='Type "DELETE" to confirm' htmlFor="del-confirm" error={error} hint="Next we ask for your password, or email you a code if you don't have one.">
          <Input id="del-confirm" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" loading={busy} disabled={confirm !== "DELETE" || !decided}>
            Delete permanently
          </Button>
        </div>
      </form>
      {stepUp.dialog}
    </>
  );
}
