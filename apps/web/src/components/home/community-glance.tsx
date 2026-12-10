import { OPEN_TO_LABEL, helpHeadline, type HomeCommunityGlance } from "@wonder/creator-community";
import { artifactType } from "@wonder/creator-studio/types";
import { Avatar, KIT, KitArt } from "@wonder/ui";
import { MessagesSquare, Radio } from "lucide-react";
import { RelativeTime } from "@/components/client-time";
import { HomeList, HomeRow, IconChip } from "./home-row";
import { SectionTitle } from "./section-title";

const WASHES = [KIT.wash.washLavender, KIT.wash.washPeach, KIT.wash.washLilacSky, KIT.wash.washRose];

/**
 * From the community (owner, 1 Oct 2026): what's alive around the creator, in one calm glance — a live Huddle, new
 * work, one thought, one ask and one person. A fixed handful, never a feed; the title goes further. Full-width rows like
 * the rest of Home (owner, 10 Dec 2026). Each row appears only when there's something real; the section disappears
 * when there's nothing.
 */
export function CommunityGlance({ g, avatars }: { g: HomeCommunityGlance & { covers: Record<string, string> }; avatars: Record<string, string> }) {
  return (
    <section id="community" aria-labelledby="community-title" className="scroll-mt-20">
      {/* The title is the way into Pulse (fewer buttons on Home). */}
      <SectionTitle id="community-title" href="/pulse">
        From Pulse
      </SectionTitle>
      {/* This week, in words — no numbers. */}
      {g.week ? (
        <p className="-mt-1.5 mb-1.5 font-display text-[14px] italic leading-snug text-ink-muted">
          <span className="sr-only">This week in Pulse: </span>
          {g.week}
        </p>
      ) : null}
      <HomeList label="From Pulse">
        {g.catchUp ? (
          <HomeRow
            href={g.catchUp.conversations === 1 ? `/pulse/conversations/${g.catchUp.firstId}` : "/pulse?filter=conversations"}
            icon={
              <IconChip>
                <MessagesSquare className="size-4 text-accent-ink" aria-hidden />
              </IconChip>
            }
            title={g.catchUp.conversations === 1 ? "A conversation you joined has moved on" : `${g.catchUp.conversations} conversations you joined have moved on`}
            hint={`${g.catchUp.conversations === 1 ? `“${g.catchUp.title}”` : `Latest: “${g.catchUp.title}”`} · ${g.catchUp.newReplies} new ${g.catchUp.newReplies === 1 ? "reply" : "replies"}`}
          />
        ) : null}
        {g.live ? (
          <HomeRow
            href={`/huddles/${g.live.huddleId}`}
            icon={
              <IconChip>
                <Radio className="size-4 text-success-ink" aria-hidden />
              </IconChip>
            }
            title={g.live.topic ?? `${g.live.participantNames[0] ?? "A creator"}'s Huddle`}
            hint={
              <>
                <span className="font-medium text-success-ink">Live now</span> · {g.live.participantCount} {g.live.participantCount === 1 ? "creator" : "creators"} talking · Join
              </>
            }
          />
        ) : null}
        {g.creations.map((c, i) => {
          const cover = g.covers[c.id];
          return (
            <HomeRow
              key={c.id}
              href={`/creations/${c.id}`}
              icon={
                cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cover} alt="" width={32} height={32} loading="lazy" decoding="async" className="size-8 rounded-full object-cover" />
                ) : (
                  <KitArt art={WASHES[i % WASHES.length]!} sizes="2rem" className="size-8 rounded-full object-cover" />
                )
              }
              title={c.title}
              hint={c.reason ?? `${artifactType(c.artifactType).label} · ${c.author.name}`}
            />
          );
        })}
        {g.thought ? (
          <HomeRow
            href={`/scrapbook/${g.thought.id}`}
            icon={<Avatar name={g.thought.author.name} src={avatars[g.thought.author.id]} size={32} />}
            title={g.thought.body ?? "A thought"}
            titleClassName="italic"
            hint={
              g.thought.reason ?? (
                <>
                  A thought · {g.thought.author.name} · <RelativeTime iso={g.thought.createdAt} />
                </>
              )
            }
          />
        ) : null}
        {g.ask ? (
          <HomeRow
            href={`/pulse/conversations/${g.ask.conversation.id}`}
            icon={<Avatar name={g.ask.author.name} src={avatars[g.ask.author.id]} size={32} />}
            title={g.ask.conversation.title}
            hint={`${helpHeadline(g.ask.conversation.intent, g.ask.author.name)} · ${g.ask.reason ?? "Offer a thought"}`}
          />
        ) : null}
        {g.person ? (
          <HomeRow
            href={g.person.person.handle ? `/creators/${g.person.person.handle}` : "/people"}
            icon={<Avatar name={g.person.person.name} src={avatars[g.person.person.id]} size={32} />}
            title={g.person.person.name}
            hint={`Someone to meet · ${g.person.reason ?? (g.person.openTo.length ? `Open to ${g.person.openTo.slice(0, 2).map((o) => OPEN_TO_LABEL[o].toLowerCase()).join(" · ")}` : (g.person.bio ?? "Creates on Wonder Creator"))}`}
          />
        ) : null}
      </HomeList>
    </section>
  );
}

type RoomItem = { projectId: string; projectTitle: string; itemId: string; title: string; kind: string; by: { id: string; name: string }; at: string };

/** New in your Creative Rooms: what room-mates shared lately — the rooms you're actually in, newest first. Full-width rows. */
export function RoomsGlance({ items, avatars }: { items: RoomItem[]; avatars: Record<string, string> }) {
  return (
    <section id="rooms" aria-labelledby="rooms-title" className="scroll-mt-20">
      <SectionTitle id="rooms-title" href="/rooms">
        New in your Creative Rooms
      </SectionTitle>
      <HomeList label="New in your Creative Rooms">
        {items.map((i) => (
          <HomeRow
            key={`${i.projectId}:${i.itemId}`}
            href={`/rooms/${i.projectId}/shared/${i.itemId}`}
            icon={<Avatar name={i.by.name} src={avatars[i.by.id]} size={32} />}
            title={
              <>
                {i.by.name.split(" ")[0]} shared <span className="italic">“{i.title}”</span>
              </>
            }
            hint={
              <>
                {i.kind === "material" ? "Material" : "Creation"} · {i.projectTitle} · <RelativeTime iso={i.at} />
              </>
            }
          />
        ))}
      </HomeList>
    </section>
  );
}
