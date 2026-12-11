/**
 * Reading aloud (docs/books.md › Reader › Listen): the words are spoken by the device's own voices (the browser's
 * speech synthesis), so nothing of the book leaves the device for a voice service and nothing is charged. These are the
 * pure parts: where a spoken piece ends, and which voice to use.
 */

/**
 * Where the piece of `text` spoken from `from` ends: one sentence at a time (a very short one joins the next), so the
 * words marked on the page are the sentence being read, and every voice keeps up.
 */
export function chunkEnd(text: string, from: number, max = 260): number {
  const window = text.slice(from, from + max);
  const ends = [...window.matchAll(/[.!?…]["”’)\]]*\s+/g)].map((m) => m.index! + m[0].length).filter((i) => i >= 40);
  if (ends.length) return from + ends[0]!;
  if (text.length - from <= max) return text.length;
  const space = window.lastIndexOf(" ");
  return space > 40 ? from + space + 1 : from + max;
}

/** The start of the word at `offset` (a place from a tap or the top of a page may fall inside a word). */
export function wordStart(text: string, offset: number): number {
  let i = Math.max(0, Math.min(offset, text.length));
  while (i > 0 && /\S/.test(text[i - 1]!)) i--;
  return i;
}

export interface VoiceLike {
  name: string;
  lang: string;
  default?: boolean;
  localService?: boolean;
}

/** The best voice for `lang` (like "en-GB"): the same language and region first, then the most natural-sounding. */
export function pickVoice<V extends VoiceLike>(voices: V[], lang: string): V | null {
  const base = lang.toLowerCase().split("-")[0] ?? "en";
  const score = (v: V) => {
    const l = v.lang.toLowerCase().replace("_", "-");
    if (!l.startsWith(base)) return -1;
    return (l === lang.toLowerCase() ? 4 : 0) + (/natural|neural|enhanced|premium/i.test(v.name) ? 3 : 0) + (/google|samantha|daniel/i.test(v.name) ? 2 : 0) + (v.default ? 1 : 0);
  };
  let best: V | null = null;
  let top = -1;
  for (const v of voices) {
    const s = score(v);
    if (s > top) {
      top = s;
      best = v;
    }
  }
  return top >= 0 ? best : null;
}

export const SPEEDS = [0.8, 1, 1.25, 1.5, 2] as const;
