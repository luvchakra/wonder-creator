import { communityTopics, listCommunities } from "@wonder/creator-community";
import { signedUrlsFor } from "@wonder/creator-library";
import { listProjects, myCrewInvites, myPartInvites, PROJECT_STATUSES, PROJECT_STATUS_LABEL, type ProjectStatus } from "@wonder/creator-projects";
import { Search } from "lucide-react";
import { BACKGROUNDS, EmptyState, PageTitle, cn, chipBase, KIT } from "@wonder/ui";
import Link from "@/components/link";
import { LocalTime } from "@/components/client-time";
import { CommunitiesList } from "@/components/community/communities-list";
import { TopicRow } from "@/components/community/topic-row";
import { ProjectCard } from "@/components/project-card";
import { communityAvatars } from "@/lib/communities";
import { flagOn } from "@/lib/features";
import { requireSession } from "@/lib/session";
import { NewProjectButton } from "./new-project";
import { BackLink } from "@/components/back-link";

export const metadata = { title: "Creative Rooms" };

/** How many topics "Latest" shows; the rest are in their Rooms. */
const LATEST = 3;

const FILTERS = [{ key: "open", label: "All" }, ...PROJECT_STATUSES.map((s) => ({ key: s, label: PROJECT_STATUS_LABEL[s] }))] as const;

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ status?: string; new?: string; q?: string }> }) {
  const { db, creator } = await requireSession();
  const sp = await searchParams;
  const openOn = await flagOn("communities_enabled");
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const status = (FILTERS.find((f) => f.key === sp.status)?.key ?? "open") as ProjectStatus | "open";
  const [all, invites, partInvites, statuses, open, topics] = await Promise.all([listProjects(db, { status, viewerId: creator.id }), myCrewInvites(db, creator.id), myPartInvites(db, creator.id), db.from("projects").select("status").limit(200),
    // Rooms others opened to anyone, latest activity first (docs/communities.md): never ranked, never by size.
    openOn && status === "open" ? listCommunities(db, { query: q, limit: 40 }).catch(() => []) : Promise.resolve([]),
    // What's being said in the viewer's own Rooms, and whether it's new to them.
    openOn && status === "open" && !q ? communityTopics(db, null, 60).catch(() => []) : Promise.resolve([]),
  ]);
  const withNew = new Set(topics.filter((t) => t.isNew).map((t) => t.community.id));
  const words = q?.toLowerCase();
  const projects = words ? all.filter((p) => `${p.title} ${p.brief}`.toLowerCase().includes(words)) : all;
  const discover = open.filter((c) => !c.isMember);
  // Only the statuses your Rooms are really in are worth a chip, and only when there's something to tell apart.
  const present = new Set((statuses.data ?? []).map((r) => r.status));
  const filters = present.size > 1 || present.has("archived") || status !== "open" ? FILTERS.filter((f) => f.key === "open" || f.key === status || present.has(f.key)) : [];
  const [covers, pictures] = await Promise.all([signedUrlsFor(db, projects.map((p) => p.coverObjectId)), communityAvatars(discover.map((c) => c.avatarObjectId))]);

  return (
    <div>
      <BackLink home="/" homeLabel="Home" className="mb-1" />
      <PageTitle art={KIT.painted.flowerBranch} title="Creative Rooms" action={<NewProjectButton canOpen={openOn} initialOpen={sp.new === "1"} />} />
      {partInvites.length ? (
        <section aria-label="Part invitations" className="mb-6 space-y-2">
          {partInvites.map((i) => (
            <Link key={i.partId} href={`/rooms/${i.projectId}#parts`} className="flex min-h-11 items-center gap-3 rounded-2xl border border-[#cfd0ff] bg-accent-softer px-4 py-3 text-[15px] text-ink hover:bg-accent-soft">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{i.invitedBy}</span> invited you to <span className="font-medium">{i.partTitle}</span> <span className="text-ink-muted">· {i.projectTitle} · this part only</span>
                {i.note ? <span className="block text-sm text-ink-muted">“{i.note}”</span> : null}
              </span>
              <span className="shrink-0 text-sm font-medium text-accent-ink">Answer</span>
            </Link>
          ))}
        </section>
      ) : null}
      {invites.length ? (
        <section aria-label="Crew invitations" className="mb-6 space-y-2">
          {invites.map((i) => (
            <Link key={i.crewId} href={`/crews/${i.crewId}`} className="flex min-h-11 items-center gap-3 rounded-2xl border border-[#cfd0ff] bg-accent-softer px-4 py-3 text-[15px] text-ink hover:bg-accent-soft">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{i.invitedBy}</span> invited you to join <span className="font-medium">{i.crewName}</span>
                {i.roleTitle ? ` as ${i.roleTitle}` : ""} <span className="text-ink-muted">· {i.projectTitle}</span>
                {i.expiresAt ? (
                  <span className="block text-sm text-ink-muted">
                    Answer by <LocalTime iso={i.expiresAt} />
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-sm font-medium text-accent-ink">View invitation</span>
            </Link>
          ))}
        </section>
      ) : null}
      {openOn && status === "open" ? (
        <form role="search" action="/rooms" className="relative mb-4 max-w-xl">
          <label htmlFor="room-search" className="sr-only">
            Find a Creative Room
          </label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input
            id="room-search"
            name="q"
            type="search"
            defaultValue={q ?? ""}
            maxLength={80}
            placeholder="Find a Room by name or interest"
            className="h-11 w-full rounded-full border border-border-soft bg-surface pl-10 pr-4 text-[14px] text-ink placeholder:text-ink-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
        </form>
      ) : null}
      {topics.length ? (
        <section aria-labelledby="rooms-latest" className="mb-5 space-y-1.5">
          <h2 id="rooms-latest" className="text-[12px] font-semibold uppercase tracking-[0.1em] text-ink-subtle">
            Latest in your Rooms
          </h2>
          <ul className="divide-y divide-border-soft overflow-hidden rounded-2xl border border-border-soft bg-surface/95 shadow-[var(--shadow-card)]">
            {topics.slice(0, LATEST).map((t) => (
              <li key={t.id} className="flex">
                <TopicRow topic={t} viewerId={creator.id} showCommunity />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {filters.length && !q ? (
      <nav aria-label="Filter Creative Rooms" className="-mx-4 mb-3 overflow-x-auto px-4 [scrollbar-width:none]">
        <ul className="flex gap-2">
          {filters.map((f) => (
            <li key={f.key}>
              <Link
                href={f.key === "open" ? "/rooms" : `/rooms?status=${f.key}`}
                aria-current={status === f.key ? "page" : undefined}
                className={cn(
                  chipBase,
                  status === f.key ? "bg-accent text-white" : "border border-border bg-surface text-ink-muted hover:border-accent",
                )}
              >
                {f.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      ) : null}
      {projects.length ? (
        <ul aria-label="Your Creative Rooms" className="grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-5 lg:grid-cols-3">
          {projects.map((p) => (
            <li key={p.id}>
              <ProjectCard hasNew={withNew.has(p.id)} p={{ ...p, coverUrl: p.coverObjectId ? (covers[p.coverObjectId] ?? null) : null }} />
            </li>
          ))}
        </ul>
      ) : q && discover.length ? null : (
        <EmptyState
          image={BACKGROUNDS.botanicalLeaves}
          title={q ? "No Creative Room matches that" : status === "open" ? "No Creative Rooms yet" : `No ${PROJECT_STATUS_LABEL[status as ProjectStatus].toLowerCase()} Creative Rooms`}
          body={q ? "Try another word, or start the Room you were looking for." : status === "open" ? "Make one piece of work with a few people, or open a Room to everyone who shares an interest. It’s Private until you say otherwise." : "Creative Rooms with this status will appear here."}
        />
      )}
      {discover.length ? (
        <div className="mt-6">
          <CommunitiesList title={q ? "Open to join" : "Discover"} items={discover} pictures={pictures} />
        </div>
      ) : null}
    </div>
  );
}
