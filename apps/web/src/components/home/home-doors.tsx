import { KIT, KitArt } from "@wonder/ui";
import { HomeList, HomeRow } from "./home-row";

/**
 * Doors under the greeting (owner, 21 Oct 2026: "only keep My Captures and My Scrapbook links"): what you caught and
 * what you wrote in the Scrapbook, each one tap away. Home no longer shows their contents, so it asks nothing for them.
 * Books and the reel generator (Trend Kit) joined them on 10 Dec 2026, as full-width rows (owner).
 */
const DOORS = [
  { href: "/captures", title: "My captures", hint: "Notes and voice notes", art: KIT.iconChip.layers },
  { href: "/scrapbook", title: "My Scrapbook", hint: "Thoughts, written down", art: KIT.iconChip.pencil },
  { href: "/books", title: "Books", hint: "Your shelf and Kindle", art: KIT.iconChip.book },
  { href: "/trends", title: "Trending", hint: "Reels from a topic", art: KIT.iconChip.video },
] as const;

export function HomeDoors() {
  return (
    <nav aria-label="Your captures, Scrapbook, Books and Trending">
      <HomeList>
        {DOORS.map((d) => (
          <HomeRow key={d.href} href={d.href} icon={<KitArt art={d.art} sizes="2rem" className="size-8" />} title={d.title} hint={d.hint} />
        ))}
      </HomeList>
    </nav>
  );
}
