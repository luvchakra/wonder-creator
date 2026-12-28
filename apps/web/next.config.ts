import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseWs = supabaseUrl.replace(/^http/, "ws");
const livekit = process.env.NEXT_PUBLIC_LIVEKIT_URL ?? process.env.LIVEKIT_URL ?? "";
// LiveKit Cloud clients fetch region settings and may reconnect to regional hosts (*.livekit.cloud).
const livekitCloud = /^wss?:\/\/[^/]+\.livekit\.cloud(\/|$)/.test(livekit) ? "wss://*.livekit.cloud https://*.livekit.cloud" : "";
// The lasting test site (docs/test-site.md) is never indexed. Set only there.
const testSite = process.env.WONDERCREATOR_TEST_SITE?.trim().toLowerCase() === "on";
const isDev = process.env.NODE_ENV !== "production";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  // blob: for a book's own stylesheets and fonts in the reader (docs/books.md): only this page's scripts can mint those URLs.
  "style-src 'self' 'unsafe-inline' blob:",
  // Creator media via short-lived signed URLs; link-preview images come from arbitrary https hosts.
  `img-src 'self' data: blob: https: ${supabaseUrl}`,
  `media-src 'self' blob: ${supabaseUrl}`,
  "font-src 'self' blob:",
  // blob: so a voice note just recorded can be read back for its waveform (fetch of the page's own object URL).
  `connect-src 'self' blob: ${supabaseUrl} ${supabaseWs} ${livekit} ${livekit.replace(/^wss/, "https")} ${livekitCloud}`.replace(/\s+/g, " ").trim(),
  "frame-src https://www.youtube-nocookie.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  // Only when the backend itself is https (a local http Supabase behind a production build would otherwise break).
  ...(isDev || !supabaseUrl.startsWith("https://") ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  transpilePackages: [
    "@wonder/core",
    "@wonder/db",
    "@wonder/ui",
    "@wonder/creator-identity",
    "@wonder/creator-soundtrack",
    "@wonder/creator-sources",
    "@wonder/creator-library",
    "@wonder/creator-community",
    "@wonder/creator-moments",
    "@wonder/creator-payments",
    "@wonder/creator-send",
    "@wonder/creator-talk",
    "@wonder/creator-brain",
    "@wonder/creator-studio",
    "@wonder/creator-huddle",
    "@wonder/creator-projects",
  ],
  serverExternalPackages: ["unpdf", "livekit-server-sdk"],
  // Vercel runs on glibc Linux, so sharp's copies for musl and WebAssembly are never loaded there, yet every function
  // would carry them, and Vercel stores each function with each deployment it keeps (docs/performance.md › Server use).
  outputFileTracingExcludes: {
    "/**": ["linuxmusl-x64", "libvips-linuxmusl-x64", "wasm32"].map((kind) => `../../node_modules/@img/sharp-${kind}/**/*`),
  },
  // Types are checked once, by CI's own `npm run typecheck` step, and nothing reaches main without it passing — so CI
  // and Vercel builds don't check them a second time (about 40% of a build). Local `next build` still does.
  typescript: { ignoreBuildErrors: Boolean(process.env.CI || process.env.VERCEL) },
  poweredByHeader: false,
  // Readable source is the first thing a copier wants: browsers get minified bundles and no source maps (checked live:
  // a .map next to a script answers 403).
  productionBrowserSourceMaps: false,
  // Routes follow the design's names (owner, 2 Oct 2026). Old addresses keep working: notifications, bookmarks and
  // shared links land on the same page under its new name. APIs (/api/v1/*) and public pages (/p/*) are unchanged.
  async redirects() {
    const moved: Array<[string, string]> = [
      ["/artifacts", "/creations"],
      ["/projects", "/rooms"],
      ["/community", "/pulse"],
      ["/space/materials", "/materials"],
      ["/space/collections", "/materials/collections"],
      ["/space/references", "/materials/references"],
      ["/space", "/materials"],
      ["/search", "/explore"],
      ["/discover", "/people"],
      ["/profile", "/me"],
      // What runs the app itself left the creator's own Settings (owner, 25 Dec 2026).
      ...["features", "connections", "careers", "reports", "privacy-requests", "feedback", "errors"].map((p): [string, string] => [`/settings/${p}`, `/admin/${p}`]),
    ];
    // Trending became part of Teasers & videos (owner, 25 Dec 2026). A topic's own page keeps its address. Not permanent:
    // browsers would remember it, and the merge should be easy to undo.
    const trending = { source: "/trends", destination: "/video-books?start=trending", permanent: false };
    return [trending, ...moved.flatMap(([from, to]) => [
      { source: from, destination: to, permanent: true },
      { source: `${from}/:path*`, destination: `${to}/:path*`, permanent: true },
    ])];
  },
  async headers() {
    const common = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=()" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
      { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
      { key: "Origin-Agent-Cluster", value: "?1" },
    ];
    return [
      ...(testSite ? [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }] : []),
      {
        // Supplied watercolor artwork: content-hashed file names, so safe to cache forever (UI redesign §46).
        source: "/brand/watercolor/:file",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // Vector Kit files: content-hashed too.
        source: "/brand/kit/:file",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // Help is behind sign-in (docs/help.md): never indexed. It's rendered per request with the session, so Next sends
        // it as private, no-store — no CDN or shared cache keeps a copy (checked in e2e/help-access.spec.ts).
        source: "/help",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        // The API is for the app, not for indexes or model training.
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noai, noimageai" }],
      },
      {
        // Everything except embeds: never framed.
        source: "/:path((?!embed/).*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          // Our windows don't share a browsing context group with other sites' (no window.opener tricks), and our
          // responses can't be pulled into other sites' pages.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-site" },
          ...common,
        ],
      },
      {
        // An applicant's status link carries their token: never sent on as a referrer, never indexed. Listed after the
        // catch-all so its Referrer-Policy wins.
        source: "/careers/status",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        // The links in sign-up and password reset emails carry a one-time token: never sent on, never indexed.
        source: "/auth/confirm",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        // Embeds of private links the creator made embeddable (the page checks that): framable by https sites,
        // and the link token is never sent on as a referrer.
        source: "/embed/:token",
        headers: [{ key: "Content-Security-Policy", value: csp.replace("frame-ancestors 'none'", "frame-ancestors https:") }, { key: "Referrer-Policy", value: "no-referrer" }, ...common],
      },
    ];
  },
};

export default nextConfig;
