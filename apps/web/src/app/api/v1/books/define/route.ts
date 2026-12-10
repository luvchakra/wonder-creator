import { DomainError } from "@wonder/core";
import { withApi } from "@/lib/api";
import { lookupWord } from "@/lib/books/dictionary";
import { defineWord } from "@/lib/books/dictionary-server";

/** GET /api/v1/books/define?word= — a word's meaning, for the reader's Look up. `{ found: false }` when there's none. */
export const GET = withApi(
  async ({ req }) => {
    const word = lookupWord(req.nextUrl.searchParams.get("word") ?? "");
    if (!word) throw new DomainError("validation", "Choose a single word to look up.");
    try {
      const def = await defineWord(word);
      return def ? { found: true, ...def } : { found: false, word };
    } catch {
      throw new DomainError("provider_unavailable", "We couldn't reach the dictionary. Try again in a moment.");
    }
  },
  { feature: "books_enabled", rateLimit: 60 },
);
