import { INTENT_LABEL } from "@wonder/creator-community/shared";
import type { CommunityTopic, communityHuddles } from "@wonder/creator-community";
import { EmptyState, KIT } from "@wonder/ui";
import { AudioLines, ChevronRight } from "lucide-react";
import Link from "next/link";
import { RelativeTime } from "@/components/client-time";
import { RemoveTopicButton } from "@/components/community/community-actions";

export type RoomHuddle = Awaited<ReturnType<typeof communityHuddles>>[number];

/**
 * A Creative Room's topics (docs/communities.md), latest activity first, with any Huddle going on from one of them above.
 * Members start topics and reply; whoever can see the Room can read them. No likes, counts of followers or ranking.
 */
export function RoomTopics({ roomId, topics, huddles, isHost, isMember }: { roomId: string; topics: CommunityTopic[]; huddles: RoomHuddle[]; isHost: boolean; isMember: boolean }) {
  const list = "divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface/95 shadow-[var(--shadow-card)]";
  return (
    <div className="space-y-3">
      {huddles.length ? (
        <ul aria-label="Live Huddles" className={list}>
          {huddles.map((h) => (
            <li key={h.id}>
              <Link href={`/huddles/${h.id}`} className="flex min-h-14 items-center gap-3 px-3.5 py-2.5 hover:bg-black/[0.02]">
                <AudioLines className="size-5 shrink-0 text-live" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium text-ink">{h.topic ?? h.fromTopic?.title ?? "A Huddle"}</span>
                  <span className="block truncate text-[12.5px] text-ink-subtle">
                    Live now · {h.people === 1 ? "1 person" : `${h.people} people`}
                    {h.names.length ? ` · ${h.names.slice(0, 3).join(", ")}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-[13px] font-medium text-accent-ink">Join</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {topics.length ? (
        <ul aria-label="Topics" className={list}>
          {topics.map((t) => (
            <li key={t.id} className="flex items-center">
              <Link href={`/pulse/conversations/${t.id}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-3.5 py-2.5 hover:bg-black/[0.02]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-[16px] leading-snug text-ink">{t.title}</span>
                  <span className="mt-0.5 block truncate text-[12.5px] text-ink-subtle">
                    <span className="text-accent-ink">{INTENT_LABEL[t.intent]}</span> · {t.author.name} · {t.postCount === 0 ? "1 post" : `${t.postCount + 1} posts`} · <RelativeTime iso={t.lastActivityAt} />
                    {t.closed ? " · Closed" : ""}
                  </span>
                </span>
                {isHost ? null : <ChevronRight className="size-4 shrink-0 text-ink-subtle" aria-hidden />}
              </Link>
              {isHost ? <RemoveTopicButton communityId={roomId} topicId={t.id} topicTitle={t.title} /> : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          art={KIT.painted.lavenderSprig}
          title="No topics yet"
          body={isMember ? "Start the first one: a question, a thought, something to read together." : "Members start topics. Join to start the first one."}
        />
      )}
    </div>
  );
}
