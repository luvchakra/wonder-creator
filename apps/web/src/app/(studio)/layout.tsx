import type { Metadata } from "next";
import { AppNav } from "@/components/app-nav";
import { FeaturesProvider } from "@/components/features";
import { PaletteProvider } from "@/components/creative-palette";
import { NavMemory } from "@/components/nav-memory";
import { AudioProvider } from "@/components/soundtrack/audio-provider";
import { ViewerProvider } from "@/components/viewer";
import { MiniPlayer, SoundtrackPanel } from "@/components/soundtrack/soundtrack-ui";
import { mediaLink } from "@wonder/core/server";
import { preloadPaletteButton } from "@/lib/brand-preload";
import { flags } from "@/lib/features";
import { requireSession } from "@/lib/session";

// Signed-in screens are never indexed or used to train models.
export const metadata: Metadata = { robots: { index: false, follow: false }, other: { robots: "noindex, nofollow, noai, noimageai" } };

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const [s, on] = await Promise.all([requireSession(), flags()]);
  // The creator's own avatar: the creator row names its object, and the stable link checks the object again when it
  // is fetched. No further lookups before the shell can render (performance.md, phase 1a).
  const avatarUrl = s.creator.avatar_object_id ? mediaLink(s.creator.avatar_object_id) : null;
  preloadPaletteButton();
  return (
    // CreativeRadio lives above every route so music keeps playing while the creator moves around (music-player §18).
    <FeaturesProvider value={on}>
    <ViewerProvider id={s.creator.id}>
    <Radio on={on.soundtrack_enabled}>
      <PaletteProvider>
        <AppNav me={{ name: s.creator.display_name || "You", handle: s.creator.handle, avatarUrl }} admin={!!s.adminEmail} />
        <main id="main" className="relative mx-auto w-full max-w-7xl px-4 pb-[calc(var(--palette-clearance)+env(safe-area-inset-bottom)+1rem)] pt-6 sm:px-6">
          {children}
        </main>
        <NavMemory />
        {on.soundtrack_enabled ? (
          <>
            <MiniPlayer />
            <SoundtrackPanel />
          </>
        ) : null}
      </PaletteProvider>
    </Radio>
    </ViewerProvider>
    </FeaturesProvider>
  );
}

/** The music engine, only while CreativeRadio is on; everything that would pause it copes with there being none. */
function Radio({ on, children }: { on: boolean; children: React.ReactNode }) {
  return on ? <AudioProvider>{children}</AudioProvider> : <>{children}</>;
}
