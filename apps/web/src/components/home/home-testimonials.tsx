import { cache } from "react";
import { testimonialsOf } from "@wonder/creator-identity";
import type { Db } from "@wonder/db";
import { Avatar } from "@wonder/ui";
import { Quote } from "lucide-react";
import { avatarUrls } from "@/lib/avatars";
import { HomeList, HomeRow, IconChip, RowContent } from "./home-row";
import { SectionTitle } from "./section-title";

const ROWS = 3;

/**
 * My Testimonials on Home (owner, 3 Oct 2026: "dedicated and fixed sections for my communities, my scrapbook, my
 * testimonials"). A fixed section: the latest notes others wrote about the creator that they chose to show, one row
 * each, then a row for the ones waiting on them, then "All testimonials" (the Profile, where they decide). No counts
 * of anything but what waits; never ranked (docs/testimonials.md).
 */
const testimonials = cache((db: Db, creatorId: string) => testimonialsOf(db, creatorId).catch(() => []));
/** Starts the read early (Home streams; this section renders only once the rest of Home is in). */
export const preloadHomeTestimonials = (db: Db, creatorId: string) => void testimonials(db, creatorId);

export async function HomeTestimonials({ db, creator }: { db: Db; creator: { id: string; handle: string | null } }) {
  const all = await testimonials(db, creator.id);
  const shown = all.filter((t) => t.status === "shown").slice(0, ROWS);
  const waiting = all.filter((t) => t.status === "pending").length;
  const avatars = await avatarUrls(db, shown.map((t) => t.from.id)).catch(() => ({}) as Record<string, string>);
  const profile = creator.handle ? `/creators/${creator.handle}` : "/me";

  return (
    <section aria-labelledby="home-testimonials-title">
      <SectionTitle id="home-testimonials-title" href={`${profile}?tab=community#testimonials`}>
        My Testimonials
      </SectionTitle>
      <HomeList label="Testimonials you show">
        {shown.map((t) => (
          <HomeRow key={t.id} href={`${profile}?tab=community#testimonials`} icon={<Avatar name={t.from.name} src={avatars[t.from.id]} size={32} />} title={t.body} titleClassName="italic" hint={t.from.name} />
        ))}
        {waiting ? (
          <HomeRow
            href="/me"
            icon={
              <IconChip>
                <Quote className="size-4 text-accent" aria-hidden />
              </IconChip>
            }
            title={waiting === 1 ? "1 testimonial waiting for you" : `${waiting} testimonials waiting for you`}
            hint="Show it on your profile or keep it private"
          />
        ) : null}
        {!shown.length && !waiting ? (
          <li className="flex min-h-[52px] items-center gap-3 px-3 py-2">
            <RowContent
              icon={
                <IconChip>
                  <Quote className="size-4 text-ink-subtle" aria-hidden />
                </IconChip>
              }
              title="Nobody has written one yet"
              hint="Testimonials are short notes others write about you"
              chevron={false}
            />
          </li>
        ) : null}
      </HomeList>
    </section>
  );
}
