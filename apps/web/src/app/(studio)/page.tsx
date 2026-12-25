import { greetingFor } from "@wonder/core";
import { Watercolor } from "@wonder/ui";
import type { Db } from "@wonder/db";
import { Suspense } from "react";
import { after } from "next/server";
import { PaletteScope } from "@/components/creative-palette";
import { HomeFeedback } from "@/components/feedback/feedback-entry";
import { HomeDoors, HomeMenu } from "@/components/home/home-doors";
import { QuickCapture } from "@/components/home/quick-capture";
import { preloadWatercolor } from "@/lib/brand-preload";
import { scheduleDiscovery } from "@/lib/home/discover";
import { journeyLine } from "@/lib/home/journey";
import { buildHomePayload, type HomePayload } from "@/lib/home/payload";
import { sweepStalePresence } from "@/lib/presence";
import { requireSession } from "@/lib/session";
import { flagOn } from "@/lib/features";
import { freePeriodOn } from "@/lib/free-period";
import { track } from "@/lib/telemetry";

export const metadata = { title: "Home" };

const CORNER_SIZES = "(min-width: 640px) 11rem, 8.5rem";

/**
 * Home (docs/phases/02-home-quick-capture.md): the greeting with one short truth, Quick Capture in the corner, then a
 * menu of plain rows, one per place the creator goes (owner, 12 Dec 2026). Never a feed, a dashboard or a chat.
 */
export default async function HomePage() {
  const { db, creator } = await requireSession();
  preloadWatercolor("cornerTopRight", CORNER_SIZES);
  after(sweepStalePresence);

  // Streaming (docs/performance.md, phase 2): the greeting, Quick Capture and the menu go out at once; only the line
  // under the greeting needs Home's queries, so it follows behind a same-height placeholder.
  const homeP = buildHomePayload(db, creator.id);
  const first = (creator.display_name || "Creator").split(" ")[0];

  return (
    <div id="home" className="mx-auto max-w-3xl lg:max-w-none space-y-4">
      <header className="relative isolate min-h-[4.5rem]">
        {/* The supplied floral corner behind the welcome — decoration only, outside the layout. */}
        <div aria-hidden className="pointer-events-none absolute -right-4 -top-3 -z-10 w-[8.5rem] sm:-right-2 sm:w-[11rem]">
          <Watercolor name="cornerTopRight" sizes={CORNER_SIZES} priority className="h-auto w-full opacity-80" />
        </div>
        <h1 className="pr-28 font-display text-[26px] leading-tight text-ink sm:text-[30px]">
          {greetingFor(new Date())}, <span className="break-words">{first}</span>
        </h1>
        {/* One short truth, as in the navbar: "3 things changed", "Nothing needs your attention." Same height while it comes. */}
        <Suspense fallback={<p aria-hidden className="mt-0.5 h-[19.5px]" />}>
          <HomeLine db={db} creatorId={creator.id} home={homeP} />
        </Suspense>
        {/* Quick note and Voice note sit in the top-right corner, over the flowers (owner, 21 Oct 2026). */}
        <QuickCapture />
      </header>

      {/* Home is a menu (owner, 12 Dec 2026: "my creations, my communities, etc. should follow the same structure as the
          first four"): two cards of plain rows, each one opening its own page. No previews, sub-lists or cards of what's
          new; those live behind the rows and in notifications. */}
      <HomeDoors />
      <HomeFeedback free={freePeriodOn()} />
      <HomeMenu testimonials={flagOn("testimonials_enabled") ? `${creator.handle ? `/creators/${creator.handle}` : "/me"}?tab=community#testimonials` : null} />
    </div>
  );
}

async function HomeLine({ db, creatorId, home: homeP }: { db: Db; creatorId: string; home: Promise<HomePayload> }) {
  const home = await homeP;
  scheduleDiscovery(db, creatorId);
  after(() => {
    track(db, "home_opened", creatorId);
    track(db, "home_mode_rendered", creatorId, { mode: home.mode, slots: 0 });
  });
  // While the first steps are still ahead and nothing else needs the creator, the line invites the next one.
  const line = home.mode === "quiet" ? (journeyLine(home.journey?.step ?? null) ?? "Nothing needs your attention.") : home.contextLine;
  return (
    <>
      <PaletteScope context={{ page: "home", strip: { continueTitle: home.continue ? home.continue.title : null, continuePublished: !!home.continue?.published, homeLine: home.contextLine } }} />
      <p data-home-mode={home.mode} className="mt-0.5 pr-28 text-[13px] text-ink-muted">
        {line}
      </p>
    </>
  );
}
