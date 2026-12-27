import type { CommunityTopic } from "@wonder/creator-community";
import { INTENT_LABEL } from "@wonder/creator-community/shared";
import { cn } from "@wonder/ui";
import Link from "@/components/link";
import { RelativeTime } from "@/components/client-time";

/**
 * One community topic: its title, the last thing said and by whom, and what kind of topic it is. "New" when someone
 * else has posted since the viewer last read it. `showCommunity` names the community when topics from several are mixed.
 */
export function TopicRow({ topic: t, viewerId, showCommunity = false }: { topic: CommunityTopic; viewerId: string; showCommunity?: boolean }) {
  const speaker = t.lastPost.by.id === viewerId ? "You" : t.lastPost.by.name;
  return (
    <Link href={`/pulse/conversations/${t.id}`} className="block min-h-14 min-w-0 flex-1 px-3.5 py-2.5 hover:bg-black/[0.02]">
      <span className="flex items-center gap-2">
        <span className={cn("min-w-0 flex-1 truncate font-display text-[16px] leading-snug text-ink", t.isNew && "font-semibold")}>{t.title}</span>
        {t.isNew ? <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-medium leading-tight text-accent-ink">New</span> : null}
      </span>
      <span className="mt-0.5 block truncate text-[13px] text-ink-muted">
        {speaker}
        {t.lastPost.excerpt ? `: ${t.lastPost.excerpt}` : " started this topic"}
      </span>
      <span className="mt-0.5 block truncate text-[12.5px] text-ink-subtle">
        {showCommunity ? `${t.community.title} · ` : ""}
        <span className="text-accent-ink">{INTENT_LABEL[t.intent]}</span> · {t.closed ? "Closed" : t.postCount === 0 ? "No replies yet" : `${t.postCount + 1} posts`} · <RelativeTime iso={t.lastActivityAt} />
      </span>
    </Link>
  );
}
