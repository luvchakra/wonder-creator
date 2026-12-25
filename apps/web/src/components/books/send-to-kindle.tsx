"use client";
import { Button, Dialog, DialogContent, KIT } from "@wonder/ui";
import { CircleAlert, Download, Loader2, Mail, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import type { BookFormat } from "@/lib/books/formats";
import type { Book, KindleSettings } from "@/lib/books/service";

/**
 * Send to Kindle for everyone, with nothing to set up (owner, 25 Dec 2026): the creator hands the book to Amazon
 * themselves, signed in to their own Amazon account, so no sender has to be approved there. On a phone the share menu
 * opens with the book attached (pick the Kindle app); on a computer the book downloads and Amazon's Send to Kindle page
 * opens beside it. The email way stays for anyone who set it up in Settings. Nothing here claims the book arrived.
 */

export const AMAZON_SEND_TO_KINDLE = "https://www.amazon.com/sendtokindle";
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

export function SendToKindle({ book, kindle, onClose, onEmail }: { book: Book | null; kindle: KindleSettings; onClose: () => void; onEmail: (b: Book) => void }) {
  const [state, setState] = useState<State>({ step: "loading" });
  const [done, setDone] = useState<string | null>(null);
  const [shareFailed, setShareFailed] = useState(false);

  useEffect(() => {
    if (!book) return;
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
  const emailReady = !!(kindle.email && kindle.sender);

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
    <Dialog open={!!book} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent title="Send to Kindle" description={book?.title} art={KIT.painted.lavenderSprig}>
        <div className="space-y-3 px-4 pb-4 pt-1 sm:px-5 sm:pb-5">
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

          {emailReady && book && takes ? (
            <button
              type="button"
              onClick={() => {
                onEmail(book);
                onClose();
              }}
              className="relative inline-flex min-h-11 items-center gap-1.5 text-[13px] text-ink-muted hover:text-accent-ink"
            >
              <Mail className="size-3.5" aria-hidden /> Or email it to {kindle.email}
            </button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
