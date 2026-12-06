/**
 * This app's own address, for server-to-server hand-overs (one background pass calling the next). It comes from
 * configuration only — never from a request: a request's Host header is the caller's to choose, and a hand-over
 * carries CRON_SECRET, which must never be sent anywhere a caller names.
 *
 * WONDERCREATOR_APP_ORIGIN wins (https, or http on localhost for development); otherwise Vercel's own
 * VERCEL_PROJECT_PRODUCTION_URL (only `main` deploys here). Neither set: null, and callers skip the hand-over.
 */
export interface OwnOriginEnv {
  WONDERCREATOR_APP_ORIGIN?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
}

export function ownOrigin(env: OwnOriginEnv = process.env as OwnOriginEnv): string | null {
  const explicit = env.WONDERCREATOR_APP_ORIGIN?.trim();
  if (explicit) {
    try {
      const u = new URL(explicit);
      const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
      return u.protocol === "https:" || (u.protocol === "http:" && local) ? u.origin : null;
    } catch {
      return null;
    }
  }
  const host = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return host && /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(host) ? `https://${host}` : null;
}
