/**
 * Looking up a word in the reader (docs/books.md › Reader › Look up). Definitions come from Wiktionary through the
 * Free Dictionary API; only the single word leaves the app, never the passage around it. The source is shown with every
 * answer (CC BY-SA). The response is external material: it is parsed into plain fields and never rendered as markup.
 */

export interface Sense {
  partOfSpeech: string;
  definition: string;
  example: string | null;
}
export interface Definition {
  word: string;
  phonetic: string | null;
  senses: Sense[];
  source: { name: string; url: string };
}

/** The word to look up, or null when the selection isn't one word (a phrase, a number, punctuation, too long). */
export function lookupWord(raw: string): string | null {
  const w = raw
    .normalize("NFC")
    .trim()
    .replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, "")
    .replace(/[’`]/g, "'");
  if (!w || w.length > 40 || !/^\p{L}[\p{L}\p{M}'-]*$/u.test(w)) return null;
  return w.toLocaleLowerCase("en");
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** At most `limit` senses, spread across parts of speech, from the API's answer; null when it has none. */
export function parseEntries(json: unknown, word: string, limit = 4): Definition | null {
  if (!Array.isArray(json)) return null;
  const perPos = new Map<string, Sense[]>();
  let phonetic: string | null = null;
  for (const entry of json as Record<string, unknown>[]) {
    phonetic ??= text(entry?.phonetic, 60) || (Array.isArray(entry?.phonetics) ? (entry.phonetics as Record<string, unknown>[]).map((p) => text(p?.text, 60)).find(Boolean) : "") || null;
    for (const m of Array.isArray(entry?.meanings) ? (entry.meanings as Record<string, unknown>[]) : []) {
      const pos = text(m?.partOfSpeech, 30);
      for (const d of Array.isArray(m?.definitions) ? (m.definitions as Record<string, unknown>[]) : []) {
        const definition = text(d?.definition, 400);
        if (!definition) continue;
        const list = perPos.get(pos) ?? [];
        list.push({ partOfSpeech: pos, definition, example: text(d?.example, 240) || null });
        perPos.set(pos, list);
      }
    }
  }
  // The first sense of each part of speech, then the rest in order.
  const lists = [...perPos.values()];
  const senses: Sense[] = [];
  for (let i = 0; senses.length < limit && lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] && senses.length < limit) senses.push(l[i]!);
  if (!senses.length) return null;
  return { word, phonetic, senses, source: { name: "Wiktionary", url: `https://en.wiktionary.org/wiki/${encodeURIComponent(word)}` } };
}
