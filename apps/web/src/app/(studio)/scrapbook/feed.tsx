"use client";
import { REPLY_POLICIES, SCRAPBOOK_KINDS, type ScrapbookPost } from "@wonder/creator-library/scrapbook-options";
import { Button, Dialog, DialogContent, EmptyState, Field, Select, Textarea, cn, chipBase } from "@wonder/ui";
import { ChevronDown, Lock, Paperclip, Users } from "lucide-react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ScrapbookPostCard } from "@/components/scrapbook-post";
import { api, errorMessage } from "@/lib/client";

type Option = { id: string; title: string; type: string };
type Tab = "everyone" | "mine" | "following";
const TABS: Array<{ key: Tab; label: string; href: string }> = [
  { key: "everyone", label: "Everyone", href: "/scrapbook" },
  { key: "mine", label: "Mine", href: "/scrapbook?tab=mine" },
  { key: "following", label: "People you follow", href: "/scrapbook?tab=following" },
];
const EMPTY: Record<Tab, string> = {
  everyone: "Be the first to share a thought or a sketch.",
  mine: "What you write above is kept here, shared or private.",
  following: "When people you follow share something, it shows here.",
};
const MAX_BODY = 5000;

type Feed = { posts: ScrapbookPost[]; nextBefore: string | null };

export function ScrapbookFeed({ tab, creatorId, initial, attachable }: { tab: Tab; creatorId: string; initial: Feed; attachable: { materials: Option[]; pieces: Option[] } }) {
  const router = useRouter();
  // The posts belong to a tab: Next keeps this component when only ?tab= changes, so a new tab brings its own, and an
  // answer that arrives after leaving a tab is dropped. The box above keeps what is being written.
  const [feed, setFeed] = useState({ tab, ...initial });
  if (feed.tab !== tab) setFeed({ tab, ...initial });
  const { posts, nextBefore } = feed;
  const [loading, setLoading] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const feedUrl = `/api/v1/scrapbook?${tab === "mine" ? `scope=creator&creator=${creatorId}` : `scope=${tab}`}`;

  return (
    <div>
      <Composer
        draftKey={`wc-scrapbook-draft:${creatorId}`}
        attachable={attachable}
        onPosted={async () => {
          const f = await api<Feed>(feedUrl);
          setFeed((now) => (now.tab === tab ? { tab, ...f } : now));
          router.refresh();
        }}
      />
      <nav aria-label="Scrapbook feeds" className="mt-4 flex gap-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            aria-current={t.key === tab ? "page" : undefined}
            className={cn(chipBase, t.key === tab ? "bg-accent font-medium text-white" : "text-ink-muted hover:bg-black/[0.04]")}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {posts.length ? (
        <ol className="mt-4 space-y-4" aria-label="Posts">
          {posts.map((p) => (
            <li key={p.id}>
              <ScrapbookPostCard post={p} />
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState className="mt-4" title="Nothing here yet" body={EMPTY[tab]} />
      )}
      {nextBefore ? (
        <div className="mt-4 flex justify-center">
          <Button
            variant="secondary"
            loading={loading}
            onClick={async () => {
              setLoading(true);
              setOlderError(null);
              try {
                const f = await api<Feed>(`${feedUrl}&before=${encodeURIComponent(nextBefore)}`);
                setFeed((now) => (now.tab === tab ? { tab, posts: [...now.posts, ...f.posts], nextBefore: f.nextBefore } : now));
              } catch {
                setOlderError("Older posts didn't load. Try again.");
              } finally {
                setLoading(false);
              }
            }}
          >
            Show older
          </Button>
        </div>
      ) : null}
      {olderError ? (
        <p role="alert" className="mt-2 text-center text-[13px] text-danger">
          {olderError}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Words first (Kunal, 25 Dec 2026: "user-friendly from a writer's perspective"): a sheet to write on, with nothing to
 * decide before the first word. What it is and who can reply wait behind one line that always says who will see it.
 * Unfinished words are kept on this device, under the creator's own key, until they are shared or cleared.
 */
function Composer({ draftKey, attachable, onPosted }: { draftKey: string; attachable: { materials: Option[]; pieces: Option[] }; onPosted: () => Promise<void> }) {
  // The page opens as something to read: the box is one line until you go to write in it.
  const [writing, setWriting] = useState(false);
  const [kind, setKind] = useState("thought");
  const [body, setBody] = useState("");
  const [kept, setKept] = useState(false);
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [replyPolicy, setReplyPolicy] = useState("anyone");
  const [materialIds, setMaterialIds] = useState<string[]>([]);
  const [artifactIds, setArtifactIds] = useState<string[]>([]);
  const [attachOpen, setAttachOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attachedTitles = [...attachable.materials.filter((m) => materialIds.includes(m.id)), ...attachable.pieces.filter((p) => artifactIds.includes(p.id))].map((x) => x.title);
  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  const isPrivate = visibility === "private";

  // Pick up where they left off. Read after mount: only the browser has it.
  useEffect(() => {
    let draft: string | null = null;
    try {
      draft = localStorage.getItem(draftKey);
    } catch {
      return;
    }
    if (!draft) return;
    // Never over words typed before the page finished loading.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the draft lives in localStorage, unreadable during SSR
    setBody((b) => b || draft);
    setKept(true);
    setWriting(true);
  }, [draftKey]);

  function write(text: string) {
    setBody(text);
    try {
      if (text.trim()) localStorage.setItem(draftKey, text);
      else localStorage.removeItem(draftKey);
      setKept(!!text.trim());
    } catch {
      // No room or no storage: don't say it is kept.
      setKept(false);
    }
  }

  return (
    <form
      aria-label="Share to your Scrapbook"
      className="rounded-2xl border border-border-soft bg-surface px-4 py-3 shadow-[0_10px_30px_-18px_rgb(107_91_149/0.35)] focus-within:border-accent/50 sm:px-6 sm:py-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api("/api/v1/scrapbook", { method: "POST", json: { kind, body, visibility, replyPolicy, materialIds, artifactIds } });
          write("");
          setMaterialIds([]);
          setArtifactIds([]);
          setOptionsOpen(false);
          await onPosted();
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor="sb-body" className="sr-only">
        What&apos;s on your mind?
      </label>
      {/* Grows with the words, up to most of the screen, so a long passage is read as a page and not through a slot. */}
      <Textarea
        id="sb-body"
        value={body}
        onChange={(e) => write(e.target.value)}
        onFocus={() => setWriting(true)}
        readOnly={busy}
        maxLength={MAX_BODY}
        rows={writing ? 6 : 1}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "sb-error" : undefined}
        placeholder={writing ? "A line, a question, a half-formed idea…" : "What’s on your mind?"}
        className={cn(
          "block resize-none rounded-none border-0 bg-transparent px-0 font-display text-[18px] leading-[1.7] shadow-none [field-sizing:content] focus:ring-0 sm:text-[20px]",
          writing ? "max-h-[60vh] min-h-44" : "min-h-11 py-1.5",
        )}
      />
      {error ? (
        <p id="sb-error" role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {attachedTitles.length ? <p className="mt-2 text-sm text-ink-muted">Attached: {attachedTitles.join(", ")}</p> : null}
      <div className={cn(!writing && "hidden")}>
        <p className="mt-1 min-h-5 text-[12.5px] text-ink-muted">
          {words ? `${words.toLocaleString("en")} ${words === 1 ? "word" : "words"}` : null}
          {words && kept ? " · Draft kept on this device" : null}
          {body.length > MAX_BODY - 500 ? ` · ${(MAX_BODY - body.length).toLocaleString("en")} characters left` : null}
        </p>
        <div className="mt-1 flex items-center gap-1 border-t border-border-soft pt-2">
          <button
            type="button"
            aria-expanded={optionsOpen}
            aria-controls="sb-options"
            onClick={() => setOptionsOpen((o) => !o)}
            className="-ml-2 inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-full px-2 text-[13px] text-ink-muted hover:bg-black/[0.04] hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {isPrivate ? <Lock className="size-4 shrink-0" aria-hidden /> : <Users className="size-4 shrink-0" aria-hidden />}
            <span className="truncate">{isPrivate ? "Only you" : "On your profile"}</span>
            <ChevronDown className={cn("size-4 shrink-0", optionsOpen && "rotate-180")} aria-hidden />
          </button>
          <Button variant="ghost" className="ml-auto px-3.5" aria-label="Attach" onClick={() => setAttachOpen(true)}>
            <Paperclip className="size-4" aria-hidden /> <span className="hidden sm:inline">Attach</span>
          </Button>
          <Button type="submit" loading={busy} disabled={!body.trim() && !materialIds.length && !artifactIds.length}>
            {isPrivate ? "Keep" : "Share"}
          </Button>
        </div>
        <div id="sb-options" className={cn("grid gap-3 pb-1 pt-3 sm:grid-cols-2", !optionsOpen && "hidden")}>
          <Field label="Who can see it" htmlFor="sb-visibility" className="sm:col-span-2">
            <Select id="sb-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as "public")}>
              <option value="public">People who can see your profile</option>
              <option value="private">Only you</option>
            </Select>
          </Field>
          <Field label="Who can reply" htmlFor="sb-replies">
            <Select id="sb-replies" value={replyPolicy} onChange={(e) => setReplyPolicy(e.target.value)} disabled={isPrivate}>
              {REPLY_POLICIES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="What it is" htmlFor="sb-kind">
            <Select id="sb-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {SCRAPBOOK_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
      <Dialog open={attachOpen} onOpenChange={setAttachOpen}>
        <DialogContent title="Attach your work" description="Attaching shares it with everyone who can see this post: its title, a short excerpt and its file. Nothing else from your Space.">
          <AttachList title="Material" options={attachable.materials} selected={materialIds} onChange={setMaterialIds} />
          <AttachList title="Creations" options={attachable.pieces} selected={artifactIds} onChange={setArtifactIds} note="People see the title; they can open it only if the Creation is already visible to them." />
          <div className="mt-4 flex justify-end">
            <Button onClick={() => setAttachOpen(false)}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>
    </form>
  );
}

function AttachList({ title, options, selected, onChange, note }: { title: string; options: Option[]; selected: string[]; onChange: (ids: string[]) => void; note?: string }) {
  return (
    <fieldset className="mt-3">
      <legend className="text-sm font-medium text-ink">{title}</legend>
      {note ? <p className="text-sm text-ink-muted">{note}</p> : null}
      {options.length ? (
        <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
          {options.map((o) => (
            <li key={o.id}>
              <label className="flex min-h-11 items-center gap-3 rounded-xl px-2 hover:bg-black/[0.03]">
                <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={selected.includes(o.id)} onChange={(e) => onChange(e.target.checked ? [...selected, o.id].slice(0, 6) : selected.filter((x) => x !== o.id))} />
                <span className="min-w-0 flex-1 truncate text-[15px] text-ink">{o.title}</span>
                <span className="text-sm text-ink-muted">{o.type.replace(/_/g, " ")}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-ink-muted">Nothing to attach yet.</p>
      )}
    </fieldset>
  );
}
