import { PROJECT_ITEM_LABEL, PROJECT_STATUS_LABEL, type ProjectCard as ProjectCardData, type ProjectItemKind } from "@wonder/creator-projects/options";
import { Badge, cn } from "@wonder/ui";
import Link from "@/components/link";
import { CommunityArt } from "@/components/community/community-art";
import { PRIVACY_LABEL } from "@wonder/creator-community/shared";
import { Globe, Link2 } from "lucide-react";
import { smallPicture } from "@wonder/core/pictures";

type Card = Pick<ProjectCardData, "id" | "title" | "brief" | "status" | "counts" | "privacy"> & { coverUrl: string | null; owner?: ProjectCardData["owner"] };

const SHOWN: ProjectItemKind[] = ["artifact", "material", "conversation", "huddle"];

/** A project at a glance: its image, name, status and what's in it. No scores, no percentages. */
export function ProjectCard({ p, className, hasNew }: { p: Card; className?: string; /** Someone posted in its topics since the viewer last read them. */ hasNew?: boolean }) {
  const inside = SHOWN.filter((k) => p.counts[k]).map((k) => `${p.counts[k]} ${(p.counts[k] === 1 ? PROJECT_ITEM_LABEL[k].one : PROJECT_ITEM_LABEL[k].many).toLowerCase()}`);
  return (
    <Link href={`/rooms/${p.id}`} className={cn("group block rounded-2xl focus-visible:outline-2", className)}>
      <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-border-soft bg-surface shadow-[var(--shadow-card)] transition-shadow group-hover:shadow-[var(--shadow-lift)]">
        {/* Without a picture, a Room keeps its own painted wash, so a wall of Rooms is never one image repeated. */}
        {p.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async" src={smallPicture(p.coverUrl, 640)} alt="" className="size-full object-cover" />
        ) : (
          <CommunityArt id={p.id} className="size-full" />
        )}
        {/* Private is the ordinary case and goes unsaid; a Room others can find says so. */}
        {p.privacy !== "private" ? (
          <Badge tone="neutral" className="absolute bottom-2 left-2">
            {p.privacy === "public" ? <Globe className="size-3" aria-hidden /> : <Link2 className="size-3" aria-hidden />} {PRIVACY_LABEL[p.privacy].label}
          </Badge>
        ) : null}
        {p.status !== "active" ? (
          <Badge tone={p.status === "archived" ? "neutral" : "accent"} className="absolute left-2 top-2">
            {PROJECT_STATUS_LABEL[p.status]}
          </Badge>
        ) : null}
      </div>
      <div className="px-1 pt-2">
        <p className="line-clamp-2 font-display text-[16px] leading-snug text-ink">{p.title}</p>
        {p.owner ? <p className="line-clamp-1 text-sm text-accent-ink">Crew · {p.owner.name}&rsquo;s Creative Room</p> : null}
        <p className="line-clamp-1 text-[13px] text-ink-muted">{hasNew ? <span className="font-medium text-accent-ink">New posts{inside.length || p.brief ? " · " : ""}</span> : null}{inside.length ? inside.join(" · ") : p.brief || (hasNew ? "" : "Nothing added yet")}</p>
      </div>
    </Link>
  );
}
