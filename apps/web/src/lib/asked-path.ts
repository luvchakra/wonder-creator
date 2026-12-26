/**
 * The page a request asked for. The proxy writes it on every request (supabase/proxy.ts) and `requireSession` reads it,
 * so someone who opens a link while signed out, from an email say, comes back to that page after signing in.
 */
export const ASKED_PATH_HEADER = "x-wonder-asked-path";

/** `base` with the way back in `next`; just `base` for Home, for no path, and for anything that isn't a path of ours. */
export function withWayBack(base: string, path: string | null | undefined): string {
  if (!path || path === "/" || !path.startsWith("/") || /^\/[/\\]/.test(path) || path.length > 1_500) return base;
  // Signing in is not a place to come back to.
  if (/^\/sign-in(?=[/?#]|$)/.test(path)) return base;
  return `${base}?next=${encodeURIComponent(path)}`;
}
