import { KIT, KitArt } from "@wonder/ui";
import { linkOn, type Flags } from "@/lib/flags";
import { HomeList, HomeRow } from "./home-row";

/**
 * Doors under the greeting (owner, 21 Oct 2026: "only keep My Captures and My Scrapbook links"): what you caught and
 * what you wrote in the Scrapbook, each one tap away. Home no longer shows their contents, so it asks nothing for them.
 * Books and the reel generator (Trend Kit) joined them on 10 Dec 2026, as full-width rows (owner). On 12 Dec 2026 the
 * owner swapped them with My Creations and My Communities (arrows on a screenshot): the creator's own work and people
 * first, Books and Trending in the second card.
 */
const DOORS = [
  { href: "/captures", title: "My captures", hint: "Notes and voice notes", art: KIT.iconChip.layers },
  { href: "/scrapbook", title: "My Scrapbook", hint: "Thoughts, written down", art: KIT.iconChip.pencil },
  { href: "/creations", title: "My Creations", hint: "Everything you're making", art: KIT.iconChip.sparkles },
  { href: "/pulse?filter=communities", title: "My Communities", hint: "People who make what you make", art: KIT.iconChip.users },
] as const;

export function HomeDoors() {
  return (
    <nav aria-label="Your captures, Scrapbook, Creations and Communities">
      <HomeList>
        {DOORS.map((d) => (
          <HomeRow key={d.href} href={d.href} icon={<KitArt art={d.art} sizes="2rem" className="size-8" />} title={d.title} hint={d.hint} />
        ))}
      </HomeList>
    </nav>
  );
}

/**
 * The rest of Home, in the same rows (owner, 12 Dec 2026: "my creations, my communities, etc. should follow the same
 * structure as the first four… no sub menus or any sub information"). A second card of the same style, after the
 * creator's own work and people. Each row opens that place's page; nothing about what's inside is shown here.
 * Teasers & videos joined on 23 Dec 2026 (docs/video-books.md).
 */
const PLACES = [
  { href: "/books", title: "Books", hint: "Your shelf and Kindle", art: KIT.iconChip.book },
  { href: "/rooms", title: "Creative Rooms", hint: "Make something with others", art: KIT.iconChip.home },
  { href: "/video-books", title: "Teasers & videos", hint: "Plan one from your story and characters", art: KIT.iconChip.camera },
  { href: "/trends", title: "Trending", hint: "Reels from a topic", art: KIT.iconChip.video },
  { href: "/pulse", title: "Pulse", hint: "Conversations, asks and people", art: KIT.iconChip.message },
] as const;

/** Places whose feature is off are left out. My Testimonials left Home on 25 Dec 2026 (owner); they live on the Profile. */
export function HomeMenu({ flags }: { flags: Flags }) {
  return (
    <nav aria-label="More places">
      <HomeList>
        {PLACES.filter((d) => linkOn(flags, d.href)).map((d) => (
          <HomeRow key={d.href} href={d.href} icon={<KitArt art={d.art} sizes="2rem" className="size-8" />} title={d.title} hint={d.hint} />
        ))}
      </HomeList>
    </nav>
  );
}
