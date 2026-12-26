/**
 * Where a new member came from (CREATOR-84, docs/member-sources.md). Client-safe: rules only. The codes, tags and order are
 * shared by every WonderApps app, and the database checks the same lists again (`app.save_member_source`).
 */
export const SOURCES = ["google", "search", "ai", "youtube", "instagram", "facebook", "linkedin", "whatsapp", "x", "reddit", "email", "wonderapps", "share", "other", "direct"] as const;
export type Source = (typeof SOURCES)[number];
export interface JoinSource {
  source: Source;
  /** The link's own tags, or empty. */
  medium: string;
  campaign: string;
  /** Which kind of page they opened first, never its address. */
  landing: string;
}

/** The browser tab alone holds it until sign-up (sessionStorage, never a cookie). */
export const JOIN_SOURCE_KEY = "wonder-join-source";

const TAG = /^[a-z0-9-]{1,40}$/;
const tag = (v: string | null) => (v && TAG.test(v) ? v : "");

const SITES: Array<[RegExp, Source]> = [
  [/(^|\.)(chatgpt|openai|claude|perplexity|copilot\.microsoft|gemini\.google)\./, "ai"],
  [/^mail\.|android\.gm$|(^|\.)outlook\./, "email"],
  [/(^|\.)google\.|googlequicksearchbox/, "google"],
  [/(^|\.)(bing|duckduckgo|yahoo|ecosia|yandex|baidu)\.|^search\.brave\./, "search"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(facebook\.com|fb\.com)$/, "facebook"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)(twitter\.com|x\.com|t\.co)$/, "x"],
  [/(^|\.)reddit\.com$/, "reddit"],
  [/(^|\.)wonderapps\.biz$/, "wonderapps"],
];
/** Pages someone passes through to sign in or pay, which say nothing about where they came from. */
const PASSED_THROUGH = /^accounts\.(google|youtube)\.|\.supabase\.co$|(^|\.)(stripe|razorpay)\.com$/;

const LANDINGS: Array<[RegExp, string]> = [
  [/^\/(welcome)?$/, "home"],
  [/^\/(about|contact|help|careers|legal|sign-up|sign-in)(\/|$)/, "$1"],
  [/^\/p\/[^/]+\/?$/, "creator-page"],
  [/^\/p\/[^/]+\/./, "published-work"],
  [/^\/s\/./, "shared-link"],
];
const landingOf = (path: string) => {
  const hit = LANDINGS.find(([at]) => at.test(path));
  return hit ? hit[1].replace("$1", path.split("/")[1]) : "other";
};

/** Pages reached from an email or part-way through signing in: never the start of a visit. */
const NOT_A_START = /^\/(auth|consent|onboarding|reset-password|forgot-password|account-help|email-off|embed)(\/|$)|^\/sign-in\/verify(\/|$)/;
/** Places inside the app that only an invitation or a member's link leads a signed-out person to. */
const INVITED_TO: Array<[RegExp, string]> = [
  [/^\/(rooms|crews)\/./, "room"],
  [/^\/huddles\/./, "huddle"],
  [/^\/pulse\/conversations\/./, "conversation"],
];

function sourceOfTag(raw: string): Source {
  // The networks add these themselves.
  if (raw === "ig") return "instagram";
  if (raw === "fb") return "facebook";
  return raw !== "direct" && (SOURCES as readonly string[]).includes(raw) ? (raw as Source) : "other";
}

function sourceOfSite(referrer: string, ownHost: string): Source | null {
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!host || host === ownHost || PASSED_THROUGH.test(host)) return null;
  return SITES.find(([at]) => at.test(host))?.[1] ?? "other";
}

/** What the first page of a visit says about where it came from; null when this page can't be the start of one. */
export function joinSource(address: string, referrer: string): JoinSource | null {
  const url = new URL(address);
  if (NOT_A_START.test(url.pathname)) return null;
  // A page that needs an account sends signed-out people to sign in, with the page they asked for (tags included) in `next`.
  const next = url.pathname === "/sign-in" ? url.searchParams.get("next") : null;
  let asked: URL | null = null;
  try {
    asked = next?.startsWith("/") ? new URL(next, url.origin) : null;
  } catch {
    /* not an address */
  }
  const landing = landingOf(url.pathname);
  const invited = asked && INVITED_TO.find(([at]) => at.test(asked.pathname));
  if (invited) return { source: "share", medium: "member", campaign: invited[1], landing };

  const tags = url.searchParams.has("utm_source") ? url.searchParams : (asked ?? url).searchParams;
  const tagged = tag(tags.get("utm_source"));
  const source = tagged ? sourceOfTag(tagged) : (sourceOfSite(referrer, url.hostname) ?? (landing === "shared-link" ? "share" : "direct"));
  // Links from our own sites carry no tags: wonderapps.biz itself advertises the apps, the others are the other apps.
  if (!tagged && source === "wonderapps") return { source, medium: /^https?:\/\/(www\.)?wonderapps\.biz(?=[:/]|$)/i.test(referrer) ? "ad" : "", campaign: "", landing };
  // The profile link on Instagram, as Instagram tags it, reads like our own tag for it.
  if (tags.get("utm_content") === "link_in_bio") return { source, medium: "profile", campaign: "bio", landing };
  return { source, medium: tag(tags.get("utm_medium")), campaign: tag(tags.get("utm_campaign")), landing };
}

/** Someone who opens an invitation later in the same visit still joins through it. */
export const isInvitation = (s: JoinSource) => s.source === "share" && s.medium === "member" && INVITED_TO.some(([, what]) => what === s.campaign);

/** What the tab kept, or null. */
export function keptJoinSource(): JoinSource | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(JOIN_SOURCE_KEY) ?? "null") as JoinSource | null;
    return v && typeof v.source === "string" ? { source: v.source, medium: String(v.medium ?? ""), campaign: String(v.campaign ?? ""), landing: String(v.landing ?? "") } : null;
  } catch {
    return null;
  }
}
export function keepJoinSource(v: JoinSource | null) {
  try {
    if (v) sessionStorage.setItem(JOIN_SOURCE_KEY, JSON.stringify(v));
    else sessionStorage.removeItem(JOIN_SOURCE_KEY);
  } catch {
    /* storage blocked: they count as unknown */
  }
}

/** A link a member shares, tagged so that someone who joins through it counts as shared. `what` names the kind of thing. */
export function sharedLink(address: string, what: "creation" | "profile" | "job"): string {
  const url = new URL(address);
  url.searchParams.set("utm_source", "share");
  url.searchParams.set("utm_medium", "member");
  url.searchParams.set("utm_campaign", what);
  return url.toString();
}
