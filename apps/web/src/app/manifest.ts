import { APP_ICONS, KIT } from "@wonder/ui";
import type { MetadataRoute } from "next";
import { getBranding } from "@/lib/branding";
import { brandFile, DEFAULTS } from "@/lib/branding-rules";
import { appOrigin } from "@/lib/contact-mail";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  // The app's own address: the manifest lists itself as a related app (below), which needs an absolute URL. Not read from
  // the request, so the file is made once and kept until the brand changes (every visit asks for it).
  const origin = (appOrigin(process.env) || "http://localhost:3000").replace(/\/$/, "");
  const { name, shortName, description, icon, values } = await getBranding();
  const background = values.backgroundColor ?? DEFAULTS.backgroundColor;
  const own = icon && ((size: string) => brandFile(`icon-${icon.version}-${size}`));
  return {
    id: "/",
    name,
    short_name: shortName,
    description,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: background,
    theme_color: background,
    // Lets a browser tab ask "is this app installed here?" (getInstalledRelatedApps), so the install banner stays away
    // once it is. The web app itself stays the preferred way in (docs/install-banner.md).
    related_applications: [{ platform: "webapp", url: `${origin}/manifest.webmanifest` }],
    prefer_related_applications: false,
    // Home screen (owner, 4 Oct 2026: white lines and a small, soft icon): full-bleed "maskable" icons that Android
    // shapes itself instead of shrinking a rounded icon onto a white plate; the rounded ones stay for everything else.
    icons: own
      ? [
          { src: own("full192"), sizes: "192x192", type: "image/png", purpose: "maskable" },
          { src: own("full512"), sizes: "512x512", type: "image/png", purpose: "maskable" },
          { src: own("192"), sizes: "192x192", type: "image/png", purpose: "any" },
          { src: own("512"), sizes: "512x512", type: "image/png", purpose: "any" },
        ]
      : [
          { src: APP_ICONS.maskable192.src, sizes: "192x192", type: "image/png", purpose: "maskable" },
          { src: APP_ICONS.maskable512.src, sizes: "512x512", type: "image/png", purpose: "maskable" },
          { src: KIT.appIconPng.s192.src, sizes: "192x192", type: "image/png", purpose: "any" },
          { src: KIT.appIconPng.s512.src, sizes: "512x512", type: "image/png", purpose: "any" },
          { src: KIT.appIcon.appIconPrimary.svg, sizes: "any", type: "image/svg+xml", purpose: "any" },
        ],
  };
}
