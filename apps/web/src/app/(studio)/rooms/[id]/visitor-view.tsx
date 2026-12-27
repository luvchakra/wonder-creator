import { communityHuddles, communityMembers, communityTopics, PRIVACY_LABEL, type Community, type CommunityMember } from "@wonder/creator-community";
import type { Db } from "@wonder/db";
import { Avatar, buttonClasses, cn } from "@wonder/ui";
import { Globe, Link2, Lock } from "lucide-react";
import Link from "@/components/link";
import { BackLink } from "@/components/back-link";
import { CommunityArt, CommunityAvatar } from "@/components/community/community-art";
import { JoinCommunityButton } from "@/components/community/community-actions";
import { PaletteScope } from "@/components/creative-palette";
import { RoomTopics } from "@/components/rooms/room-topics";
import { avatarUrls } from "@/lib/avatars";
import { communityAvatars, communityCovers } from "@/lib/communities";

const ROLE: Record<CommunityMember["access"], string> = { owner: "Owner", admin: "Moderator", member: "Member" };

/**
 * A Creative Room as someone outside it sees it (docs/communities.md): only what the Room's privacy lets them see — its
 * name, what it's about, its people and its topics — and one way in. Its work, tasks, chat, budget and rights are never
 * read here. A Private Room reaches this only for someone with an open invitation.
 */
export async function VisitorView({ db, viewerId, room, view }: { db: Db; viewerId: string; room: Community; view: "topics" | "members" }) {
  const id = room.id;
  const [members, topics, huddles, covers, pictures] = await Promise.all([
    communityMembers(db, id).catch(() => []),
    view === "topics" && !room.invited ? communityTopics(db, id).catch(() => []) : Promise.resolve([]),
    view === "topics" && !room.invited ? communityHuddles(db, id).catch(() => []) : Promise.resolve([]),
    communityCovers([room.coverMaterialId]),
    communityAvatars([room.avatarObjectId]),
  ]);
  const avatars = await avatarUrls(db, members.slice(0, 200).map((m) => m.id)).catch(() => ({}) as Record<string, string>);
  const Icon = { public: Globe, unlisted: Link2, private: Lock }[room.privacy];
  const shown = room.invited ? "members" : view;
  return (
    <>
      <PaletteScope context={{ page: "community", ids: { projectId: id }, facts: { member: false, host: false }, strip: { label: `${room.title} · Creative Room` } }} />
      <div className="mx-auto max-w-2xl space-y-4 lg:max-w-none">
        <BackLink home="/rooms" homeLabel="Creative Rooms" className="-mb-2" />
        <header className="relative overflow-hidden rounded-3xl shadow-[var(--shadow-lift)]">
          <CommunityArt id={id} coverUrl={room.coverMaterialId ? (covers[room.coverMaterialId] ?? null) : null} className="h-[200px] w-full sm:h-[240px]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1e1b4b]/75 via-[#1e1b4b]/20 to-transparent" aria-hidden />
          <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-4 text-white sm:gap-4 sm:p-5">
            <CommunityAvatar id={id} title={room.title} src={room.avatarObjectId ? pictures[room.avatarObjectId] : null} size={72} className="ring-[3px]" />
            <div className="min-w-0 space-y-1">
              <p className="flex items-center gap-1.5 text-[12px] font-medium uppercase tracking-[0.14em] text-white/80">
                <Icon className="size-3.5" aria-hidden /> {PRIVACY_LABEL[room.privacy].label} Creative Room
              </p>
              <h1 className="break-words font-display text-[28px] leading-[1.1] [text-wrap:balance] sm:text-[38px]">{room.title}</h1>
            </div>
          </div>
        </header>
        <section aria-label="About this Creative Room" className="space-y-3">
          {room.brief ? <p className="max-w-3xl whitespace-pre-line break-words font-display text-[16.5px] italic leading-snug text-ink-muted">{room.brief}</p> : null}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {/* An invitation is answered on its own page, where the note, the role and Decline are. */}
            {room.invited && room.crewId ? (
              <Link href={`/crews/${room.crewId}`} className={buttonClasses({ size: "md" })}>
                View invitation
              </Link>
            ) : (
              <JoinCommunityButton id={id} joined={false} />
            )}
            <p className="min-w-0 flex-1 text-[12.5px] text-ink-subtle">
              {room.invited ? "You’re invited." : "Join to start topics, reply and see the work shared here."} Owner <span className="text-ink">{room.owner.name}</span>
            </p>
          </div>
        </section>
        {room.invited ? null : (
          <nav aria-label="Creative Room" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
            {(["topics", "members"] as const).map((v) => (
              <Link key={v} href={v === "topics" ? `/rooms/${id}` : `/rooms/${id}?tab=members`} aria-current={shown === v ? "page" : undefined} scroll={false} className="inline-flex min-h-11 shrink-0 items-center">
                <span className={cn("inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium", shown === v ? "bg-accent-soft text-accent-ink ring-1 ring-accent/30" : "bg-surface-muted text-ink-muted hover:text-ink")}>{v === "topics" ? "Topics" : "Members"}</span>
              </Link>
            ))}
          </nav>
        )}
        {shown === "topics" ? (
          <RoomTopics roomId={id} topics={topics} huddles={huddles} isHost={false} isMember={false} viewerId={viewerId} />
        ) : (
          <ul aria-label="Members" className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface/95">
            {members.map((m) => {
              const row = (
                <>
                  <Avatar name={m.name} src={avatars[m.id] ?? null} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-medium text-ink">{m.name}</span>
                    <span className="block truncate text-[12.5px] text-ink-subtle">{m.access === "member" ? (m.roleTitle ?? "Member") : ROLE[m.access]}</span>
                  </span>
                </>
              );
              const cls = "flex min-h-13 items-center gap-3 px-3.5 py-2";
              return <li key={m.id}>{m.handle ? <Link href={`/creators/${m.handle}`} className={cn(cls, "hover:bg-black/[0.02]")}>{row}</Link> : <div className={cls}>{row}</div>}</li>;
            })}
          </ul>
        )}
      </div>
    </>
  );
}
