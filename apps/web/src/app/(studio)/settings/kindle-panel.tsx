"use client";
import { Button, Field, Input, Switch } from "@wonder/ui";
import { Check, Copy } from "lucide-react";
import Link from "@/components/link";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { kindleAddress } from "@/lib/books/formats";
import type { KindleSettings } from "@/lib/books/service";

/**
 * Books & Kindle (docs/books.md): the creator's Send to Kindle address, set once. Amazon only accepts a book from an
 * address the creator has approved in their own Amazon account, so the address books are sent from is shown here to
 * copy. Without a connected mailbox it says so, plainly, and the shelf still works.
 */
export function KindlePanel({ initial }: { initial: KindleSettings }) {
  const [saved, setSaved] = useState(initial);
  const [email, setEmail] = useState(initial.email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const limit = Math.round(saved.maxBytes / 1024 / 1024);

  const save = async (patch: { email: string | null; autoSend?: boolean }, done: string) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const next = await api<KindleSettings>("/api/v1/books/kindle", { method: "PUT", json: patch });
      setSaved(next);
      setEmail(next.email ?? "");
      setNote(done);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const typed = email.trim().toLowerCase();
  const changed = typed !== (saved.email ?? "");

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[17px] font-semibold text-ink">Books &amp; Kindle</h2>
        <p className="mt-0.5 text-[13px] text-ink-muted">
          Send to Kindle works from any book&rsquo;s menu on <Link href="/books" className="font-medium text-accent-ink hover:underline">your shelf</Link>, with nothing to set up. Optional: have books emailed to your Kindle instead, including each new book as it&rsquo;s added. That needs one step in your Amazon account.
        </p>
      </div>

      {!saved.sender ? (
        <p role="status" className="rounded-xl border border-border-soft bg-surface-muted px-3 py-2 text-[13px] text-ink-muted">
          <span className="font-medium text-ink">Sending to Kindle isn&rsquo;t connected.</span> You can save your address now; books will be sent once it is.
        </p>
      ) : null}

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!kindleAddress(typed)) return setError("That doesn't look like a Kindle address. It ends in @kindle.com.");
          void save({ email: typed }, "Saved. New books will go to this Kindle.");
        }}
      >
        <Field label="Your Kindle address" htmlFor="kindle-email" error={error} hint="In your Amazon account: Manage Your Content and Devices › Preferences › Personal Document Settings. It ends in @kindle.com.">
          <Input id="kindle-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="yourname@kindle.com" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" loading={busy} disabled={!typed || !changed}>
            Save
          </Button>
          {saved.email ? (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void save({ email: null }, "Removed. Books stay on your shelf and are no longer sent.")}>
              Remove address
            </Button>
          ) : null}
          {note ? (
            <span role="status" className="text-[13px] text-success-ink">
              {note}
            </span>
          ) : null}
        </div>
      </form>

      {saved.sender ? (
        <section aria-labelledby="kindle-approve" className="rounded-xl border border-[#f1dfb8] bg-warning-soft/60 px-3 py-2.5">
          <h3 id="kindle-approve" className="text-sm font-medium text-ink">
            One step in your Amazon account
          </h3>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            Amazon only accepts books from senders you approve. On the same Personal Document Settings page, add this address to your <span className="font-medium text-ink">Approved Personal Document E-mail List</span>. Until you do, Amazon quietly turns the books away.
          </p>
          <div className="mt-2 flex min-h-11 items-center gap-2 rounded-lg border border-border-soft bg-surface px-3">
            <code className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{saved.sender}</code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(saved.sender!).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                });
              }}
              className="relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-accent-ink before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] hover:bg-accent-softer"
            >
              {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </section>
      ) : null}

      <div className="flex min-h-11 items-center justify-between gap-3 border-t border-border-soft pt-3">
        <label htmlFor="kindle-auto" className="min-w-0">
          <span className="block text-sm text-ink">Send new books automatically</span>
          <span className="block text-[13px] text-ink-muted">Each book goes to your Kindle as soon as it&rsquo;s added. Off: send from the book&rsquo;s menu.</span>
        </label>
        <Switch id="kindle-auto" label="Send new books automatically" checked={saved.autoSend} disabled={busy || !saved.email} onCheckedChange={(v) => void save({ email: saved.email, autoSend: v }, v ? "New books will be sent." : "New books will wait for you.")} />
      </div>

      <p className="text-[12.5px] text-ink-subtle">Amazon takes EPUB, PDF, Word, RTF and text files up to {limit} MB by email. Delivery usually takes a few minutes and needs your Kindle to be online.</p>
    </div>
  );
}
