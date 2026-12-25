"use client";
import { COMMUNITY_PRIVACY, CONVERSATION_INTENTS, INTENT_HINT, INTENT_LABEL, PRIVACY_LABEL, type CommunityPrivacy, type ConversationIntent } from "@wonder/creator-community/shared";
import { Button, ConfirmDialog, Dialog, DialogContent, Input, KIT, Menu, MenuContent, MenuItem, MenuTrigger, Textarea, cn } from "@wonder/ui";
import { ChevronDown, Globe, Link2, Lock, MoreHorizontal, Plus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";

/**
 * A Creative Room's open side (docs/communities.md). Each is one clear step: choose who can find it, join or leave, start a topic,
 * or — for its owner and moderators — take a topic out. Nothing here is a feed or a counter.
 */

export const PRIVACY_ICON = { public: Globe, unlisted: Link2, private: Lock } as const;

/** Public · Unlisted · Private, as three compact rows (one choice, each with its one-line meaning). */
export function PrivacyChoice({ value, onChange }: { value: CommunityPrivacy; onChange: (p: CommunityPrivacy) => void }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-[13px] font-medium text-ink">Who can find it</legend>
      <div className="divide-y divide-border-soft overflow-hidden rounded-xl border border-border-soft">
        {COMMUNITY_PRIVACY.map((p) => {
          const Icon = PRIVACY_ICON[p];
          return (
            <label key={p} className={cn("flex min-h-12 cursor-pointer items-center gap-2.5 px-3 py-1.5", value === p ? "bg-accent-soft/60" : "hover:bg-surface-muted")}>
              <input type="radio" name="room-privacy" value={p} checked={value === p} onChange={() => onChange(p)} className="size-4 accent-[var(--color-accent)]" />
              <Icon className={cn("size-4 shrink-0", value === p ? "text-accent-ink" : "text-ink-subtle")} aria-hidden />
              <span className="min-w-0">
                <span className="block text-[13.5px] font-medium text-ink">{PRIVACY_LABEL[p].label}</span>
                <span className="block text-[12px] leading-snug text-ink-subtle">{PRIVACY_LABEL[p].hint}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Its owner changes who can find a Creative Room. Members and topics stay whichever they choose. */
function RoomPrivacyDialog({ id, privacy, open, onOpenChange }: { id: string; privacy: CommunityPrivacy; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [value, setValue] = useState(privacy);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Who can find this Creative Room" description="Its members and topics stay whichever you choose. Only members can post." art={KIT.iconChip.message}>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await api(`/api/v1/communities/${id}`, { method: "PATCH", json: { privacy: value } });
              onOpenChange(false);
              router.refresh();
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <PrivacyChoice value={value} onChange={setValue} />
          {/* Opening a Private Room shows people things that were only its members' until now, so it says which. */}
          {privacy === "private" && value !== "private" ? (
            <p role="status" className="rounded-xl bg-accent-softer px-3 py-2 text-[13px] leading-snug text-ink">
              Before anyone joins, they&rsquo;ll see its name, brief, pictures, members and topics, including the topics already here. Anyone who joins also sees the work shared with the crew, the tasks, the chat and the budget.
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="w-full" loading={busy} disabled={value === privacy}>
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Who can find a Creative Room, as one quiet line; its owner changes it right there. */
export function CommunityPrivacyButton({ id, privacy, canChange }: { id: string; privacy: CommunityPrivacy; canChange: boolean }) {
  const [open, setOpen] = useState(false);
  const Icon = PRIVACY_ICON[privacy];
  const label = PRIVACY_LABEL[privacy].label;
  if (!canChange)
    return (
      <p className="flex items-center gap-1.5 text-[13px] text-ink-subtle">
        <Icon className="size-3.5" aria-hidden /> {label}
      </p>
    );
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Who can find this Creative Room: ${label}. Change`} className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-medium text-accent-ink hover:underline">
        <Icon className="size-3.5" aria-hidden /> {label} <ChevronDown className="size-3.5" aria-hidden />
      </button>
      {open ? <RoomPrivacyDialog id={id} privacy={privacy} open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}

/** Join (one tap; a Private community takes only people its hosts invited) or, once in, Leave — leaving asks first and can be undone by joining again. */
export function JoinCommunityButton({ id, joined, owner, compact, invited }: { id: string; joined: boolean; owner?: boolean; compact?: boolean; invited?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  async function act(path: "join" | "leave") {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/v1/communities/${id}/${path}`, { method: "POST" });
      setConfirm(false);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (owner) return null;
  if (!joined) {
    return (
      <span className="inline-flex flex-col">
        <Button size={compact ? "sm" : "md"} variant={compact ? "soft" : "primary"} loading={busy} onClick={() => void act("join")}>
          {compact ? "Join" : invited ? "Accept and join" : "Join"}
        </Button>
        {error ? (
          <span role="alert" className="mt-1 text-[12.5px] text-danger">
            {error}
          </span>
        ) : null}
      </span>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setConfirm(true)} className="inline-flex min-h-11 items-center px-1 text-[13px] text-ink-subtle hover:text-ink hover:underline">
        Leave this Creative Room
      </button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Leave this Creative Room?"
        body={error ?? "You won't see members-only things here any more. Your topics and posts stay, and what you made stays yours. To come back to a Private Room, you need a new invitation."}
        confirmLabel="Leave"
        busy={busy}
        onConfirm={() => void act("leave")}
      />
    </>
  );
}

/** "Start a topic": a sheet (opened from the page or from the Palette with ?new=topic). */
export function StartTopicButton({ communityId, title }: { communityId: string; title: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const fromPalette = sp.get("new") === "topic";
  const [open, setOpen] = useState(fromPalette);
  const [seen, setSeen] = useState(fromPalette);
  // The Palette leaf navigates here with ?new=topic; open the sheet each time it does.
  if (fromPalette !== seen) {
    setSeen(fromPalette);
    if (fromPalette) setOpen(true);
  }
  const close = (o: boolean) => {
    setOpen(o);
    if (!o && fromPalette) router.replace(`${pathname}?tab=topics`, { scroll: false });
  };
  return (
    <>
      <Button size="sm" variant="soft" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden /> Start a topic
      </Button>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent title="Start a topic" description={`In ${title}. Whoever can see this Creative Room can read it; members post.`} art={KIT.iconChip.message}>
          {open ? <TopicBody communityId={communityId} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function TopicBody({ communityId }: { communityId: string }) {
  const router = useRouter();
  const [intent, setIntent] = useState<ConversationIntent>("discuss");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const r = await api<{ conversation: { id: string } }>(`/api/v1/communities/${communityId}/topics`, { method: "POST", json: { intent, title, body: body || undefined } });
          router.push(`/pulse/conversations/${r.conversation.id}`);
        } catch (err) {
          setError(errorMessage(err));
          setBusy(false);
        }
      }}
    >
      <div role="radiogroup" aria-label="What kind" className="flex flex-wrap gap-x-1.5">
        {CONVERSATION_INTENTS.map((i) => (
          <button key={i} type="button" role="radio" aria-checked={intent === i} title={INTENT_HINT[i]} onClick={() => setIntent(i)} className="inline-flex min-h-11 items-center">
            <span className={cn("inline-flex h-8 items-center rounded-full px-3 text-[13px] font-medium", intent === i ? "bg-accent-soft text-accent-ink ring-1 ring-accent/30" : "bg-surface-muted text-ink-muted hover:text-ink")}>
              {INTENT_LABEL[i]}
            </span>
          </button>
        ))}
      </div>
      <div className="space-y-1">
        <label htmlFor="topic-title" className="text-[13px] font-medium text-ink">
          Topic
        </label>
        <Input id="topic-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder="Reading aloud changes the line breaks" autoFocus />
      </div>
      <div className="space-y-1">
        <label htmlFor="topic-body" className="text-[13px] font-medium text-ink">
          First post
        </label>
        <Textarea id="topic-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} className="min-h-24" />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="w-full" loading={busy} disabled={title.trim().length < 3}>
        Start the topic
      </Button>
    </form>
  );
}

/** Owner and moderators: take a topic out of the community (the topic stays with its author). */
export function RemoveTopicButton({ communityId, topicId, topicTitle }: { communityId: string; topicId: string; topicTitle: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <button type="button" aria-label={`More for “${topicTitle}”`} className="mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-subtle hover:bg-black/5 hover:text-ink">
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem destructive onSelect={() => setOpen(true)}>
            Remove from the Creative Room
          </MenuItem>
        </MenuContent>
      </Menu>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Remove this topic from the Creative Room?"
        body={error ?? `“${topicTitle}” leaves the Room. Its author keeps it, with its posts.`}
        confirmLabel="Remove"
        destructive
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          setError(null);
          try {
            await api(`/api/v1/communities/${communityId}/topics/${topicId}`, { method: "DELETE" });
            setOpen(false);
            router.refresh();
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}
