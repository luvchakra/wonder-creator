import { fenceUntrusted, UNTRUSTED_POLICY } from "@wonder/core/server";
import { z } from "zod";
import type { CreativeModelProvider } from "../providers/types";

/**
 * Finding a free book (docs/books.md › Find a free book). The model only reads what the creator typed and the
 * catalogue entries the server already found; it never fetches, never names a download link and never decides what is
 * legal to download (the sources are fixed in the app). Two small calls: turn the ask into catalogue searches, then
 * order what came back by how well it answers the ask.
 */

export const BookSearchPlanSchema = z.object({
  /** One to three short catalogue searches: a title and author, or a subject in a few words. */
  searches: z.array(z.string().min(1).max(80)).min(1).max(3),
  /** One short line on what the creator seems to want, in their words, or null when the ask is already plain. */
  understood: z.string().max(140).nullable(),
});
export type BookSearchPlan = z.infer<typeof BookSearchPlanSchema>;

export const BookRankingSchema = z.object({
  picks: z
    .array(
      z.object({
        ref: z.string().max(120),
        /** Why this one fits, in under 12 words; never praise or a rating. */
        why: z.string().max(100).nullable(),
      }),
    )
    .max(12),
});
export type BookRanking = z.infer<typeof BookRankingSchema>;

export interface BookCandidate {
  ref: string;
  title: string;
  author: string | null;
  source: string;
  year?: number | null;
  language?: string | null;
}

const PLAN_SYSTEM = `You help a reader find a free, public-domain ebook in Project Gutenberg and the Internet Archive's public-domain collection.
Turn what they typed into one to three short catalogue searches. A catalogue search is plain words that would appear in a book's title, author name or subject, e.g. "Meditations Marcus Aurelius", "Pride and Prejudice Austen", "stoicism".
- If they name or describe a specific book, the first search is its usual English title and author surname. Fix misspellings. Translate a non-English title to the title it is known by, and keep the original as another search.
- If they describe a topic or mood, give searches for two or three well-known public-domain books that fit (by title and author), or the subject itself.
- Never add words like "pdf", "free", "download" or "ebook".
"understood" is one short plain line saying what you looked for (e.g. "Marcus Aurelius' Meditations, the Stoic classic"), or null if the ask was already a plain title.`;

const RANK_SYSTEM = `You order ebook search results by how well each answers a reader's ask. Prefer the book they asked for, then complete works over extracts or study guides, then a readable English edition unless they asked for another language.
Return only refs that appear in the results, best first, and leave out results that clearly don't answer the ask. "why" is under 12 plain words saying what the result is (e.g. "The full text, translated by George Long"), or null. Never invent details.
${UNTRUSTED_POLICY}`;

/** Catalogue searches for what the creator typed. */
export async function planBookSearch(provider: CreativeModelProvider, query: string): Promise<BookSearchPlan> {
  const out = await provider.structured({
    task: "book_search",
    system: PLAN_SYSTEM,
    messages: [{ role: "user", content: `The reader typed: ${query.slice(0, 200)}` }],
    schema: BookSearchPlanSchema,
    schemaName: "book_search_plan",
    hints: { title: query.slice(0, 80) },
  });
  const searches = [...new Set(out.value.searches.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 3);
  return { searches: searches.length ? searches : [query], understood: out.value.understood?.trim() || null };
}

/** The candidates in the order that best answers the ask. Refs the model made up are dropped. */
export async function rankBookResults(provider: CreativeModelProvider, query: string, candidates: BookCandidate[]): Promise<BookRanking["picks"]> {
  if (!candidates.length) return [];
  const lines = candidates.map((c) => [c.ref, c.title, c.author ? `by ${c.author}` : null, c.year ? String(c.year) : null, c.language ? `language ${c.language}` : null, c.source].filter(Boolean).join(" | ")).join("\n");
  const out = await provider.structured({
    task: "book_search",
    system: RANK_SYSTEM,
    messages: [{ role: "user", content: `The reader asked for: ${query.slice(0, 200)}\n\nResults (ref | title | author | year | language | source):\n${fenceUntrusted("catalogue results", lines, 12_000)}` }],
    schema: BookRankingSchema,
    schemaName: "book_ranking",
  });
  const known = new Set(candidates.map((c) => c.ref));
  const seen = new Set<string>();
  return out.value.picks.filter((p) => known.has(p.ref) && !seen.has(p.ref) && seen.add(p.ref));
}
