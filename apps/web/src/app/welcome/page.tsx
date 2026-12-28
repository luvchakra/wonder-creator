import { AppName, BACKGROUNDS, KIT, KitArt, buttonClasses, cn } from "@wonder/ui";
import { ArrowDown, ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/link";
import { CreatorPageScene, HeroScene, HuddleScene, MaterialsScene, PulseScene, RoomScene, SharedPieceScene, StudioScene, WritingScene } from "@/components/landing/scenes";
import { SiteFooter, SiteHeader } from "@/components/public/site-chrome";
import { canJoin, COMING_SOON } from "@/lib/doors";
import { doors } from "@/lib/doors-server";
import { ClosedButton } from "@/components/public/closed-button";
import { WaitlistForm } from "@/components/public/waitlist-form";
import { flagsFor } from "@/lib/features";
import { brandText } from "@/lib/branding";
import type { Flag } from "@/lib/flags";

export async function generateMetadata(): Promise<Metadata> {
  const rename = await brandText();
  return {
    title: { absolute: rename("Wonder Creator — Everything begins with a little wonder") },
    description: "Keep your notes, photos and voice memos in one place, turn them into stories, carousels, audio and more, and share them when you’re ready.",
  };
}

/**
 * Public landing page (docs/landing.md) — what signed-out visitors see at `/`. It says what someone can do here and why
 * it helps them, in everyday words, and claims only what works for them today. An expressive surface: one dominant action
 * (Start Creating), editorial type, product scenes drawn from the real app, quiet motion that stops for reduced motion.
 */

const STEPS = [
  { title: "Keep it", line: "Write a note, record your voice, or add photos, files and links. Everything is easy to find again, and private until you share it.", Scene: MaterialsScene },
  { title: "Make it", line: "Start from something you kept or from a blank page. Your words are saved as you go, and you can go back to any version you kept.", Scene: WritingScene },
  { title: "Share it", line: "Send a private link, or publish it on a page of its own. You choose who sees it, and you can take it down at any time.", Scene: SharedPieceScene },
] as const;

const FORMATS = [
  { name: "Writing", line: "Stories, poems and scripts you can hear read aloud." },
  { name: "Carousel", line: "Your words, slide by slide, with a picture for each." },
  { name: "Images", line: "A photo story with a line under every picture." },
  { name: "Video", line: "A plan for your film, shot by shot, ready to shoot." },
  { name: "Audio", line: "Record a song, a story or a podcast, and add music." },
  { name: "Presentation", line: "Slides with speaker notes, to present or save as a PDF." },
] as const;

const TOGETHER = [
  { title: "Pulse", line: "Ask a question or get a second opinion on something you’re making.", Scene: PulseScene, art: KIT.painted.blossomSprig },
  { title: "Creative Rooms", line: "Make a song, a podcast or a story with friends, or join people who share your interest.", Scene: RoomScene, art: KIT.painted.lavenderSprig },
  { title: "Huddles", line: "Talk it through live. A Huddle ends when everyone leaves, and it isn’t recorded.", Scene: HuddleScene, art: KIT.painted.coralLeaves },
] as const;

/** Extras a platform administrator can switch off (docs/feature-flags.md): each shows only while visitors would find it inside. */
const EXTRAS: ReadonlyArray<{ flag: Flag; title: string; line: string }> = [
  { flag: "video_books_enabled", title: "Teasers & videos", line: "Turn your story into a guide to its characters, places and shots, or look up what’s trending on a topic." },
  { flag: "books_enabled", title: "Books", line: "Read your own books on a private shelf, and find free classics to add to it." },
  { flag: "soundtrack_enabled", title: "CreativeRadio", line: "Pick a mood and have music on while you work." },
  { flag: "dejavu_enabled", title: "DejaVu", line: "Name a place, a person or a feeling, and gather everything that belongs to it." },
];

const h2 = "font-display text-[32px] leading-[1.08] tracking-[-0.01em] text-ink [text-wrap:balance] sm:text-[44px]";
const lede = "mt-3 max-w-[36rem] text-[16px] leading-relaxed text-ink-muted sm:text-[17px]";
const section = "mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14";

/** Rebuilt in the background at most once an hour (the end of the free period), and at once when a feature is switched. */
export const revalidate = 3600;

export default async function WelcomePage() {
  const [on, open] = await Promise.all([flagsFor("users"), doors()]);
  const joining = canJoin(open);
  const extras = EXTRAS.filter((e) => on[e.flag]);
  return (
    <div className="relative min-h-dvh overflow-x-clip bg-cream text-ink">
      <KitArt art={KIT.texture.texturePaper} priority className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[140vh] w-full object-cover opacity-[0.35]" />

      <SiteHeader />

      <main id="main" className="relative z-10">
        {/* 1 · Hero */}
        <section aria-labelledby="hero-title" className="mx-auto grid max-w-6xl items-center gap-6 px-4 pb-8 pt-6 sm:px-6 sm:pt-10 lg:grid-cols-[1.05fr_1fr] lg:pb-12">
          <div className="max-w-xl motion-safe:animate-[rise_600ms_ease-out_both]">
            <h1 id="hero-title" className="font-display text-[44px] leading-[1] tracking-[-0.02em] text-ink [text-wrap:balance] sm:text-[60px] lg:text-[72px]">
              Everything begins with a little <em className="text-brand-gradient pr-1 italic">wonder</em>.
            </h1>
            <p className="mt-4 max-w-[31rem] text-[17px] leading-relaxed text-ink-muted sm:text-[18px]">
              Keep your notes, photos and voice memos in one place. When you’re ready, turn them into a story, a carousel, a podcast or something else you’re proud to share.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
              {joining ? (
                <Link href="/sign-up" data-primary-action className={cn(buttonClasses({ size: "lg" }), "px-7 shadow-[0_14px_30px_-12px_rgb(110_86_207/0.6)]")}>
                  Start Creating <ArrowRight className="size-4" aria-hidden />
                </Link>
              ) : (
                <ClosedButton className="px-7">Start Creating · {COMING_SOON}</ClosedButton>
              )}
              <a href="#how" className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-medium text-ink-muted hover:text-ink">
                See how it works <ArrowDown className="size-4" aria-hidden />
              </a>
            </div>
            {joining ? null : (
              <div id="waitlist" className="mt-5 max-w-md scroll-mt-6">
                <WaitlistForm primary />
              </div>
            )}
          </div>
          <HeroScene />
        </section>

        {/* 2 · How it works */}
        <section id="how" aria-labelledby="how-title" className="relative scroll-mt-4">
          <KitArt art={KIT.botanical.botanicalSprig3} sizes="14rem" className="pointer-events-none absolute -left-16 top-6 hidden w-44 opacity-50 xl:block" />
          <div className={section}>
            <h2 id="how-title" className={h2}>
              From a small idea to something <em className="italic">finished</em>.
            </h2>
            <ol className="mt-6 grid gap-4 md:grid-cols-3">
              {STEPS.map(({ title, line, Scene }) => (
                <li key={title} className="flex flex-col gap-3 rounded-[1.6rem] border border-white/80 bg-white/55 p-3 shadow-[0_24px_50px_-36px_rgb(76_60_120/0.45)] backdrop-blur-sm">
                  <div className="h-40 sm:h-44">
                    <Scene />
                  </div>
                  <div className="px-1.5 pb-1.5">
                    <h3 className="font-display text-[22px] leading-tight text-ink">{title}</h3>
                    <p className="mt-1 text-[14.5px] leading-snug text-ink-muted">{line}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 3 · What you can make */}
        <section aria-labelledby="make-title" className="relative isolate overflow-hidden bg-[linear-gradient(180deg,transparent_0%,#f6f0fb_18%,#fbf1ea_100%)]">
          <KitArt art={KIT.wash.washLilacSky} className="pointer-events-none absolute -right-40 top-10 -z-10 w-[42rem] opacity-50" />
          <div className={cn(section, "grid items-center gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-12")}>
            <div>
              <h2 id="make-title" className={h2}>
                What will you <em className="italic">make</em>?
              </h2>
              <dl aria-label="What you can make" className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                {FORMATS.map((f) => (
                  <div key={f.name} className="border-t border-accent/15 pt-2.5">
                    <dt className="font-display text-[19px] leading-tight text-ink">{f.name}</dt>
                    <dd className="mt-0.5 text-[14px] leading-snug text-ink-muted">{f.line}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-5 max-w-[34rem] text-[15px] leading-relaxed text-ink-muted">
                Stuck? <span className="font-medium text-ink">CreativeMind</span>, the AI helper, can suggest a direction or tidy a draft. Nothing changes until you say so.
              </p>
            </div>
            <StudioScene />
          </div>
        </section>

        {/* 4 · Together */}
        <section aria-labelledby="together-title" className={section}>
          <h2 id="together-title" className={h2}>
            Creativity is better when <em className="italic">shared</em>.
          </h2>
          <p className={lede}>Find people who enjoy what you enjoy. There are no likes and no rankings, so you can show unfinished work.</p>
          <ul className="mt-6 grid gap-3 md:grid-cols-3 md:gap-4">
            {TOGETHER.map(({ title, line, Scene, art }) => (
              <li key={title} className="relative isolate flex flex-col gap-4 overflow-hidden rounded-[1.6rem] bg-[linear-gradient(170deg,#ffffff_0%,#faf5ef_100%)] p-4 shadow-[0_24px_50px_-36px_rgb(76_60_120/0.45)] sm:p-5">
                <KitArt art={art} sizes="6rem" className="pointer-events-none absolute -bottom-3 -right-2 -z-10 h-24 w-auto opacity-60 md:hidden" />
                <div className="pr-14 md:pr-0">
                  <h3 className="font-display text-[23px] leading-tight text-ink">{title}</h3>
                  <p className="mt-1 text-[14.5px] leading-snug text-ink-muted">{line}</p>
                </div>
                <div className="mt-auto hidden md:block">
                  <Scene />
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* 5 · Your own page, and the extras that are switched on */}
        <section aria-labelledby="page-title" className="relative isolate overflow-hidden">
          <KitArt art={KIT.wash.washPeach} className="pointer-events-none absolute -left-40 top-10 -z-10 w-[40rem] opacity-60" />
          <div className={cn(section, "grid items-center gap-8 lg:grid-cols-[1fr_1.1fr] lg:gap-12")}>
            <div>
              <h2 id="page-title" className={h2}>
                A <em className="italic">beautiful home</em> for your work.
              </h2>
              <p className={lede}>Get a page of your own with one link to share. Pick one of five styles and choose exactly what appears on it.</p>
              {extras.length > 0 ? (
                <>
                  <h3 className="mt-7 font-display text-[21px] text-ink">Also inside</h3>
                  <dl className="mt-2 divide-y divide-accent/15 border-y border-accent/15">
                    {extras.map((e) => (
                      <div key={e.flag} className="py-2.5 sm:grid sm:grid-cols-[9.5rem_1fr] sm:gap-3">
                        <dt className="text-[15px] font-medium text-ink">{e.title}</dt>
                        <dd className="text-[14px] leading-snug text-ink-muted">{e.line}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : null}
            </div>
            <CreatorPageScene />
          </div>
        </section>

        {/* 6 · Final call */}
        <section aria-labelledby="final-title" className="relative isolate overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BACKGROUNDS.pastelClouds} alt="" loading="lazy" width={1920} height={1080} className="absolute inset-0 -z-10 size-full object-cover" />
          <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-cream via-cream/50 to-cream/70" />
          <div className="mx-auto max-w-3xl px-4 py-14 text-center sm:py-20">
            <h2 id="final-title" className="font-display text-[36px] leading-[1.05] tracking-[-0.02em] text-ink [text-wrap:balance] sm:text-[54px]">
              What’s on your <em className="text-brand-gradient pr-1 italic">mind</em>?
            </h2>
            <p className="mx-auto mt-3 max-w-md text-[16px] leading-relaxed text-ink">Start with one line, a photo or a voice note. <AppName /> keeps it private until you decide otherwise.</p>
            {joining ? (
              <Link href="/sign-up" className={cn(buttonClasses({ size: "lg" }), "mt-6 px-8 shadow-[0_14px_30px_-12px_rgb(110_86_207/0.6)]")}>
                Start Creating <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
                <ClosedButton className="px-8">Start Creating · {COMING_SOON}</ClosedButton>
                <a href="#waitlist" className="inline-flex min-h-11 items-center text-[15px] font-medium text-accent-ink hover:underline">
                  Join the waitlist
                </a>
              </div>
            )}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
