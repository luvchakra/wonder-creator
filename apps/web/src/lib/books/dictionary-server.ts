import "server-only";
import { safeFetch } from "@wonder/core/server";
import { parseEntries, type Definition } from "./dictionary";

/** Look a word up (see `dictionary.ts`). Null when the dictionary has no entry; throws when it can't be reached. */
export async function defineWord(word: string, fetchImpl?: typeof fetch): Promise<Definition | null> {
  const res = await safeFetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { maxBytes: 400_000, timeoutMs: 6_000, accept: "application/json", userAgent: "WonderCreatorReader/1.0", fetchImpl });
  if (res.status === 404) return null;
  if (res.status !== 200) throw new Error(`dictionary ${res.status}`);
  try {
    return parseEntries(JSON.parse(new TextDecoder().decode(res.body)), word);
  } catch {
    return null;
  }
}
