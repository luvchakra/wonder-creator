import { KIT, KitArt } from "@wonder/ui";
import { CommunityAvatar } from "@/components/community/community-art";
import type { HomePayload } from "@/lib/home/payload";
import { HomeList, HomeRow } from "./home-row";
import { SectionTitle } from "./section-title";

type Mine = NonNullable<HomePayload["communities"]>["mine"];

const SHOWN = 4;
const PRIVACY: Record<Mine[number]["privacy"], string> = { public: "Public", unlisted: "Unlisted", private: "Private" };

/**
 * Communities on Home (owner, 3 Oct 2026: "make communities easier to find from home"). Full-width rows like the rest
 * of Home (owner, 10 Dec 2026): what's new in a community (the row passed in), then the creator's own communities, one
 * row each. The title opens Communities in Pulse, where Discover is. With none yet, one quiet invitation instead. No
 * counts, no ranking.
 */
export function HomeCommunities({ mine, hearing }: { mine: Mine | null; hearing: React.ReactNode }) {
  const list = (mine ?? []).slice(0, SHOWN);
  return (
    <section id="communities" aria-labelledby="communities-title" className="scroll-mt-20">
      <SectionTitle id="communities-title" href="/pulse?filter=communities">
        My Communities
      </SectionTitle>
      <HomeList label="Your communities">
        {hearing}
        {list.length ? (
          list.map((c) => (
            <HomeRow
              key={c.id}
              href={`/communities/${c.id}`}
              icon={<CommunityAvatar id={c.id} title={c.title} src={c.picture} size={32} />}
              title={c.title}
              hint={`${PRIVACY[c.privacy]}${c.isHost ? " · You host it" : ""}`}
            />
          ))
        ) : (
          <HomeRow
            href="/pulse?filter=communities"
            icon={<KitArt art={KIT.painted.lavenderSprig} sizes="2rem" className="h-8 w-auto" />}
            title="Find people who make what you make"
            hint="Join a community, or start one of your own"
          />
        )}
      </HomeList>
    </section>
  );
}
