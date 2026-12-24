/**
 * App errors (docs/app-errors.md): what a failure is called, and what may be kept about it. Creators' words, names, ids and
 * links are taken out before anything is stored or emailed.
 */
const UUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi;

/** "/api/v1/books/<uuid>" → "/api/v1/books/[id]", using the route's own parameters where they are known. */
export function routePattern(pathname: string, params: Record<string, unknown> = {}): string {
  const names = new Map<string, string>();
  for (const [name, value] of Object.entries(params)) for (const v of Array.isArray(value) ? value : [value]) if (typeof v === "string") names.set(v, name);
  return pathname
    .split("/")
    .map((segment) => {
      let plain = segment;
      try {
        plain = decodeURIComponent(segment);
      } catch {
        // Not valid encoding: compare it as it came.
      }
      const name = names.get(plain) ?? names.get(segment);
      return name ? `[${name}]` : segment.replace(UUID, "[id]");
    })
    .join("/")
    .slice(0, 200);
}

/** A page's file path as its address: "/app/(studio)/creations/[id]/page" → "/creations/[id]". */
export function pageRoute(routePath: string): string {
  const parts = routePath.split("/").filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith("@"));
  if (parts[0] === "app") parts.shift();
  if (parts.at(-1) === "page" || parts.at(-1) === "route") parts.pop();
  return `/${parts.join("/")}`.slice(0, 200);
}

/** An error's message with anything a person may have written taken out. The names of code and columns stay. */
export function cleanDetail(raw: string): string {
  return raw
    .replace(/\bhttps?:\/\/\S+/gi, "[link]")
    .replace(/[^\s@<>"']+@[^\s@<>"']+/g, "[email]")
    .replace(/(\b(?:reading|setting|column|relation|function|constraint|table|property|module)\s+)?(["'`])((?:(?!\2).)*)\2/gi, (_all, before: string | undefined, q: string, inner: string) =>
      before && /^[\w.$-]{1,60}$/.test(inner) ? `${before}${q}${inner}${q}` : `${before ?? ""}[…]`,
    )
    .replace(UUID, "[id]")
    .replace(/\d{4,}/g, "[n]")
    .replace(/\S{61,}/g, "[…]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

export interface AppFailure {
  fingerprint: string;
  event: string;
  route: string | null;
  detail: string | null;
  ref: string | null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** A logged error as one kind of failure: the same thing breaking in the same place is the same kind. */
export function failureOf(event: string, fields: Record<string, unknown>, hash: (s: string) => string): AppFailure {
  const route = str(fields.pattern) ?? (str(fields.route) ? routePattern(str(fields.route)!) : null);
  const said = [str(fields.code), str(fields.cause) ?? str(fields.error)].filter(Boolean).join(": ");
  const detail = said ? cleanDetail(said) : null;
  return { fingerprint: hash(JSON.stringify([event, route, detail])), event: event.slice(0, 80), route: route?.slice(0, 200) ?? null, detail, ref: str(fields.requestId)?.slice(0, 80) ?? null };
}

/** What an administrator's "Send a test alert" is logged as. */
export const TEST_ALERT = "alerts.test";

/** In plain words, what went wrong. */
export function failureTitle(event: string, detail: string | null): string {
  if (event === TEST_ALERT) return "Test alert, nothing is broken";
  if (event.startsWith("page.")) return "A page didn’t load";
  if (event.startsWith("mail.")) return "An email couldn’t be sent";
  if (event.startsWith("jobs.")) return "Background work failed";
  if (event.startsWith("brain.") || event.startsWith("talk.")) return "CreativeMind couldn’t answer";
  if (event.startsWith("api.") || event.startsWith("request.")) return detail?.startsWith("provider_failed") ? "A connected service failed" : "Something a creator did failed";
  return "Something failed";
}
