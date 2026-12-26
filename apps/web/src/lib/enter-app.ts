/**
 * Go on after signing in, or after anything else that changes what this session may open (a code, a new password, the
 * consent page). A full load, not a route change: `/` is the landing page signed out and Home signed in, and the sign-in
 * pages link to it, so the router may already hold the signed-out one. `router.replace` with `router.refresh` then
 * sometimes left a blank page (26 Dec 2026, about 1 sign-in in 10). Same-site paths only; anything else goes Home.
 */
export function enterApp(path: string) {
  window.location.replace(sameSite(path, window.location.origin));
}

/** The path, or Home when the browser would read it as another site's address ("//evil.example", "/\evil.example"). */
export function sameSite(path: string, origin: string): string {
  if (!path.startsWith("/")) return "/";
  try {
    const url = new URL(path, origin);
    return url.origin === origin && !url.pathname.startsWith("//") ? `${url.pathname}${url.search}${url.hash}` : "/";
  } catch {
    return "/";
  }
}
