"use client";
import { Button, Dialog, DialogContent, Field, Input, KIT } from "@wonder/ui";
import { Check, ChevronDown, CircleAlert, Copy, Download, Loader2, Mail, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { kindleAddress, kindleErrorMessage, type BookFormat, type KindleError } from "@/lib/books/formats";
import type { Book, KindleSettings } from "@/lib/books/service";

/**
 * Send to Kindle (docs/books.md). Owner, 28 Dec 2026: "directly use the email approach only, and open the window only if
 * there is problem with email setup". One press emails the book when a Kindle address is saved and the mailbox is
 * connected; this sheet opens only to set that up, to say why a send failed, or when a sent book hasn't arrived. Each
 * of those also offers Amazon's own way (25 Dec 2026): the share menu on a phone, or download + Amazon's page, which
 * needs no approval. Nothing here claims the book arrived.
 */

export const AMAZON_SEND_TO_KINDLE = "https://www.amazon.com/sendtokindle";
/** Manage Your Content and Devices, where Personal Document Settings (the approved list, the Kindle address) live. */
export const AMAZON_DEVICES = "https://www.amazon.com/mycd";
/** What Amazon's own Send to Kindle takes (its help pages, Dec 2026). Word files are not on the list. */
const AMAZON_TAKES: readonly BookFormat[] = ["epub", "pdf", "rtf", "txt"];
/** Amazon's Send to Kindle page takes files up to 200 MB. */
const AMAZON_MAX_BYTES = 200 * 1024 * 1024;
/** A phone holds the whole book in memory to share it; past this, the download way is kinder. */
const SHARE_MAX_BYTES = 60 * 1024 * 1024;

type FileInfo = { url: string; name: string; mime: string; format: BookFormat };
type State = { step: "loading" } | { step: "ready"; info: FileInfo; file: File | null } | { step: "error"; message: string };

const coarse = () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches && !window.matchMedia("(any-pointer: fine)").matches;

/** True when this browser can put a file of this kind in the phone's share menu (iPhone Safari, Android Chrome). */
function canShareFile(name: string, mime: string): boolean {
  if (!coarse() || typeof navigator.canShare !== "function") return false;
  try {
    return navigator.canShare({ files: [new File([""], name, { type: mime })] });
  } catch {
    return false;
  }
}

/** Why the sheet is open: nothing set up yet, a send that failed, or a sent book that hasn't turned up. */
export type SheetReason = { kind: "setup" } | { kind: "failed"; error: KindleError | null; message?: string } | { kind: "missing" };

export function SendToKindle({
  book,
  kindle,
  reason,
  onClose,
  onEmail,
  onSaved,
}: {
  book: Book;
  kindle: KindleSettings;
  reason: SheetReason;
  onClose: () => void;
  onEmail: (b: Book) => void;
  onSaved: (k: KindleSettings) => void;
}) {
  const mailbox = !!kindle.sender;
  const error = reason.kind === "failed" ? reason.error : null;
  // Email can't help these: no mailbox, or a book over Amazon's email limit. Then Amazon's way is the way.
  const emailCanWork = mailbox && error !== "not_connected" && error !== "too_large" && book.sizeBytes <= kindle.maxBytes;
  const needsAddress = !kindle.email || error === "no_address";
  const [amazon, setAmazon] = useState(!emailCanWork);

  const send = () => {
    onEmail(book);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent title="Send to Kindle" description={book.title} art={KIT.painted.lavenderSprig}>
        <div className="space-y-3 px-4 pb-4 pt-1 sm:px-5 sm:pb-5">
          {reason.kind === "failed" ? (
            <p role="alert" className="flex items-start gap-2 text-[14px] text-ink">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden /> {reason.message ?? kindleErrorMessage(error, kindle.maxBytes)}
            </p>
          ) : null}

          {!emailCanWork ? (
            <p className="text-[14px] text-ink-muted">
              {!mailbox || error === "not_connected" ? "Emailing books isn’t connected yet. Send it with Amazon’s own way instead:" : "This book is too large to email. Send it with Amazon’s own way instead:"}
            </p>
          ) : needsAddress ? (
            <EmailSetup kindle={kindle} onSaved={(k) => (onSaved(k), send())} />
          ) : reason.kind === "missing" ? (
            <>
              <p className="text-[14px] text-ink-muted">It was emailed to {kindle.email}. Amazon delivers within minutes, and quietly drops books from senders you haven&rsquo;t approved.</p>
              <ApproveSender sender={kindle.sender!} />
              <p className="text-[13px] text-ink-muted">
                If Amazon emailed you &ldquo;Verify your Kindle document&rdquo;, press <span className="font-medium text-ink">Verify Request</span> in it within 48 hours. Your Kindle needs to be online.
              </p>
              <Button className="w-full" onClick={send}>
                <Mail className="size-4" aria-hidden /> Send it again
              </Button>
            </>
          ) : (
            <>
              <ApproveSender sender={kindle.sender!} />
              <Button className="w-full" onClick={send}>
                <Mail className="size-4" aria-hidden /> Try again
              </Button>
            </>
          )}

          {amazon ? (
            <AmazonWay book={book} />
          ) : (
            <button type="button" onClick={() => setAmazon(true)} className="relative inline-flex min-h-11 items-center gap-1.5 text-[13px] text-ink-muted hover:text-accent-ink">
              <ChevronDown className="size-3.5" aria-hidden /> Or use Amazon&rsquo;s own way, with nothing to approve
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The one step in Amazon: approve the address books come from. Shown with Copy and a link to the page. */
function ApproveSender({ sender }: { sender: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-xl border border-[#f1dfb8] bg-warning-soft/60 px-3 py-2.5">
      <p className="text-[13px] text-ink-muted">
        In Amazon, open{" "}
        <a href={AMAZON_DEVICES} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-ink underline underline-offset-2">
          Manage Your Content and Devices
        </a>{" "}
        › Preferences › Personal Document Settings, and add this address to the <span className="font-medium text-ink">Approved Personal Document E-mail List</span>:
      </p>
      <div className="mt-2 flex min-h-11 items-center gap-2 rounded-lg border border-border-soft bg-surface px-3">
        <code className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{sender}</code>
        <button
          type="button"
          onClick={() => void navigator.clipboard?.writeText(sender).then(() => (setCopied(true), setTimeout(() => setCopied(false), 2000)))}
          className="relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-accent-ink before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] hover:bg-accent-softer"
        >
          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
    </div>
  );
}

/** First time: approve the sender in Amazon, then type the Kindle address once. Saving sends this book. */
function EmailSetup({ kindle, onSaved }: { kindle: KindleSettings; onSaved: (k: KindleSettings) => void }) {
  const [email, setEmail] = useState(kindle.email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const typed = email.trim().toLowerCase();
    if (!kindleAddress(typed)) return setError("That doesn’t look like a Kindle address. It ends in @kindle.com.");
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<KindleSettings>("/api/v1/books/kindle", { method: "PUT", json: { email: typed } }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="text-[14px] text-ink-muted">Set this up once, and every book after goes to your Kindle in one press.</p>
      <ApproveSender sender={kindle.sender!} />
      <Field label="Your Kindle address" htmlFor="kindle-address" error={error} hint="On the same Amazon page, under Send-to-Kindle E-Mail Settings. It ends in @kindle.com.">
        <Input id="kindle-address" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="yourname@kindle.com" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Button type="submit" className="w-full" loading={busy} disabled={!email.trim()}>
        <Mail className="size-4" aria-hidden /> Save and send
      </Button>
    </form>
  );
}

/** Amazon's own way: the share menu on a phone, or download + Amazon's page. Fetches the file only once shown. */
function AmazonWay({ book }: { book: Book }) {
  const [state, setState] = useState<State>({ step: "loading" });
  const [done, setDone] = useState<string | null>(null);
  const [shareFailed, setShareFailed] = useState(false);

  useEffect(() => {
        // Mounted once per book (keyed by the shelf), so the state starts fresh for each.
    let live = true;
    (async () => {
      try {
        const info = await api<FileInfo>(`/api/v1/books/${book.id}/file`);
        // The share menu needs the file itself, ready before the tap: a phone only opens it straight from a tap.
        let file: File | null = null;
        if (AMAZON_TAKES.includes(info.format) && book.sizeBytes <= SHARE_MAX_BYTES && canShareFile(info.name, info.mime)) {
          const res = await fetch(info.url);
          if (res.ok) file = new File([await res.blob()], info.name, { type: info.mime });
        }
        if (live) setState({ step: "ready", info, file });
      } catch (e) {
        if (live) setState({ step: "error", message: errorMessage(e) });
      }
    })();
    return () => {
      live = false;
    };
  }, [book]);

  const ready = state.step === "ready" ? state : null;
  const tooBig = !!book && book.sizeBytes > AMAZON_MAX_BYTES;
  const takes = ready ? AMAZON_TAKES.includes(ready.info.format) && !tooBig : true;
  const share = !!ready?.file && !shareFailed;

  const download = (info: FileInfo, openAmazon: boolean) => {
    const a = document.createElement("a");
    a.href = info.url;
    a.download = info.name;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (openAmazon) window.open(AMAZON_SEND_TO_KINDLE, "_blank", "noopener");
    setDone(openAmazon ? "On Amazon’s page, drop in the book you just downloaded. It appears on your Kindle in a few minutes." : "Downloaded.");
  };

  const shareNow = async (file: File) => {
    try {
      await navigator.share({ files: [file], title: book?.title });
      setDone("Sent to the share menu. If you chose Kindle and tapped Send, it appears on your Kindle in a few minutes.");
    } catch (e) {
      // Closing the menu is a choice, not a failure. Anything else: offer the download instead.
      if (!(e instanceof DOMException && e.name === "AbortError")) setShareFailed(true);
    }
  };

  return (
        <div className="space-y-3">
          {state.step === "loading" ? (
            <p role="status" className="flex min-h-11 items-center gap-2 text-[14px] text-ink-muted">
              <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden /> Getting the book ready…
            </p>
          ) : state.step === "error" ? (
            <p role="alert" className="flex items-start gap-2 text-[14px] text-ink">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden /> {state.message}
            </p>
          ) : !takes ? (
            <>
              <p className="text-[14px] text-ink-muted">
                {tooBig ? "This book is over Amazon’s 200 MB limit. You can still download it." : "Amazon doesn’t take Word files this way. Download it and save it as a PDF first, then send that."}
              </p>
              <Button size="sm" onClick={() => download(state.info, false)}>
                <Download className="size-4" aria-hidden /> Download
              </Button>
            </>
          ) : share ? (
            <>
              <ol className="list-decimal space-y-0.5 pl-5 text-[14px] text-ink-muted">
                <li>Tap the button, then choose <span className="font-medium text-ink">Kindle</span>.</li>
                <li>Tap <span className="font-medium text-ink">Send</span>. The book goes to your Kindle library.</li>
              </ol>
              <Button className="w-full" onClick={() => void shareNow(state.file!)}>
                <Share className="size-4" aria-hidden /> Open the share menu
              </Button>
              <p className="text-[12.5px] text-ink-subtle">Needs Amazon&rsquo;s Kindle app on this phone, signed in.</p>
            </>
          ) : (
            <>
              <ol className="list-decimal space-y-0.5 pl-5 text-[14px] text-ink-muted">
                <li>The book downloads, and Amazon&rsquo;s Send to Kindle page opens.</li>
                <li>Sign in there if asked, and drop the book in. It appears on your Kindle in a few minutes.</li>
              </ol>
              <Button className="w-full" onClick={() => download(state.info, true)}>
                <Download className="size-4" aria-hidden /> Download and open Amazon
              </Button>
            </>
          )}

          {done ? (
            <p role="status" className="text-[13px] text-success-ink">
              {done}
            </p>
          ) : null}

        </div>
  );
}
