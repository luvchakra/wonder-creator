/** URL helpers for CreatorSend (pure; network access lives in the ingestion adapters). */

export function parseYouTubeId(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\.|^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0] || null;
  else if (host === "youtube.com" || host === "music.youtube.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/);
      if (m) id = m[2];
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

const URL_RE = /\bhttps?:\/\/[^\s<>"`]+/gi;

/** At most this many links of one note become Materials of their own; the note keeps the rest in its words. */
export const MAX_LINKS = 20;

/** The link without the sentence around it: closing punctuation goes, and a closing bracket goes unless the link opened it. */
function trimLink(url: string): string {
  let u = url;
  for (;;) {
    const last = u.at(-1) ?? "";
    const open = last === ")" ? "(" : last === "]" ? "[" : null;
    const unopened = open !== null && u.split(last).length > u.split(open).length;
    if (!unopened && !/[.,;:!?'*]/.test(last)) return u;
    u = u.slice(0, -1);
  }
}

/**
 * The links in pasted content ("multiple URLs" intake), and whether it says anything besides them. The words themselves
 * are never cut up: a note is kept exactly as it was written, links included.
 */
export function splitLinks(text: string): { urls: string[]; hasWords: boolean } {
  const urls = [...new Set((text.match(URL_RE) ?? []).map(trimLink))];
  return { urls, hasWords: /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(text.replace(URL_RE, " ")) };
}

/** A character from its number; a number that isn't one (a broken or hostile page) becomes the replacement mark. */
function fromCode(n: number): string {
  return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "\ufffd";
}

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => fromCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => fromCode(parseInt(n, 16)))
    .replace(/&amp;/g, "&"); // last, so "&amp;lt;" reads as the "&lt;" it stands for
}

function meta(html: string, name: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, "i");
  const tag = html.match(re)?.[0];
  // The value ends at the quote it began with: "It's a tide" is one title.
  const found = tag?.match(/content=(?:"([^"]*)"|'([^']*)')/i);
  const content = found?.[1] ?? found?.[2];
  return content ? decodeEntities(content).trim() : null;
}

export interface PageSummary {
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  text: string;
}

/** Extract readable metadata/text from untrusted HTML without executing anything. */
export function extractPage(html: string, baseUrl: string): PageSummary {
  const clean = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const title = meta(clean, "og:title") ?? decodeEntities(clean.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim() ?? null;
  const description = meta(clean, "og:description") ?? meta(clean, "description");
  let image = meta(clean, "og:image");
  if (image) {
    try {
      const u = new URL(image, baseUrl);
      image = u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
    } catch {
      image = null;
    }
  }
  const body = clean.match(/<(article|main)[^>]*>([\s\S]*?)<\/\1>/i)?.[2] ?? clean.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? clean;
  const text = decodeEntities(
    body
      .replace(/<(br|\/p|\/h[1-6]|\/li|\/div)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t\r]+/g, " ")
      .replace(/\n\s*\n+/g, "\n\n"),
  )
    .trim()
    .slice(0, 50000);
  return { title: title || null, description, image, siteName: meta(clean, "og:site_name"), text };
}
