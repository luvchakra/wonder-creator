"use client";
import { BACKGROUNDS, BrandBackground, Button } from "@wonder/ui";

/** Every page outside the signed-in app (published work, shared links, legal pages, onboarding, sign-in) that didn't load. */
export default function PageError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main id="main" className="grid min-h-dvh place-items-center p-6">
      <BrandBackground src={BACKGROUNDS.mistyMountains} overlay="soft" className="w-full max-w-xl rounded-3xl border border-border-soft">
        <div role="alert" className="p-10 text-center">
          <h1 className="font-display text-4xl text-ink">This didn&apos;t load</h1>
          <p className="mt-2 text-ink-muted">It&apos;s a problem on our side, and it&apos;s usually brief.</p>
          <Button className="mt-6" onClick={() => retry()}>
            Try again
          </Button>
        </div>
      </BrandBackground>
    </main>
  );
}
