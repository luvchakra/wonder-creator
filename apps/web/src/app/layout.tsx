import { APP_ICONS, AppBrandProvider, KIT } from "@wonder/ui";
import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import { InstallBanner } from "@/components/install-banner";
import { JoinSourceKeeper } from "@/components/join-source";
import { clientBrand, getBranding } from "@/lib/branding";
import { brandCss, brandFile, DEFAULTS } from "@/lib/branding-rules";
import { flagsFor } from "@/lib/features";
import { INSTALL_CAPTURE_SCRIPT } from "@/lib/install-banner";
import { isTestSite } from "@/lib/test-site";
import "./globals.css";

// Brand typography (brand board §8): Inter for UI, Playfair Display for display/headings.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"], display: "swap", style: ["normal", "italic"] });

/** The name, words, icon and colours come from Platform admin › Branding (docs/branding.md), else the supplied brand. */
export async function generateMetadata(): Promise<Metadata> {
  const { name, description, icon } = await getBranding();
  const own = icon && ((size: string) => brandFile(`icon-${icon.version}-${size}`));
  return {
    title: { default: name, template: `%s · ${name}` },
    description,
    // Vector Kit app icon: vector for modern tabs, PNG fallbacks and the home-screen icon.
    icons: {
      icon: own
        ? [{ url: own("192"), sizes: "192x192", type: "image/png" }]
        : [
            { url: KIT.appIcon.appIconPrimary.svg, type: "image/svg+xml" },
            { url: KIT.appIconPng.s192.src, sizes: "192x192", type: "image/png" },
          ],
      // iOS rounds the corners itself: a full-bleed icon, so no dark or white corners show.
      apple: { url: own ? own("apple") : APP_ICONS.apple180.src, sizes: "180x180" },
    },
    manifest: "/manifest.webmanifest",
    // Added to the Home Screen on iOS, it opens full screen under its own name, with the status bar over the cream.
    appleWebApp: { capable: true, title: name, statusBarStyle: "default" },
    // Next writes the standard `mobile-web-app-capable`; older iOS still reads Apple's own name for it.
    other: { "apple-mobile-web-app-capable": "yes" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const { values } = await getBranding();
  return { themeColor: values.backgroundColor ?? DEFAULTS.backgroundColor, width: "device-width", initialScale: 1 };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [branding, flags] = await Promise.all([getBranding(), flagsFor("users")]);
  const css = brandCss(branding.values);
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable}`}>
      <head>
        {/* Holds Chrome's install offer if it arrives before the app has loaded (install banner; no storage, no network). */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE_SCRIPT }} />
        {/* Only when colours were chosen: they win over the tokens, which sit in a cascade layer. */}
        {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
      </head>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-surface focus:px-4 focus:py-2 focus:shadow-lg">
          Skip to content
        </a>
        {/* Only on the test site (docs/test-site.md), so it's never mistaken for the live one. */}
        {isTestSite() && <p className="bg-accent-ink px-4 pb-1 pt-[max(0.25rem,env(safe-area-inset-top))] text-center text-xs font-medium text-white">Test site · made-up data only</p>}
        {/* Phones and tablets that can install the app, above every top bar (docs/install-banner.md). */}
        <AppBrandProvider value={clientBrand(branding)}>
          <InstallBanner />
          <JoinSourceKeeper on={flags.member_sources_enabled} />
          {children}
        </AppBrandProvider>
      </body>
    </html>
  );
}
