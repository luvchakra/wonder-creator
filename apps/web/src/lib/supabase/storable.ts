/**
 * Text pasted from PDFs and old files can carry NUL characters, and a title cut to a length can end in half an emoji.
 * Postgres can store neither and refuses the whole row, so the last step before the database cleans them: a NUL goes,
 * half a character becomes "\ufffd". `JSON.stringify` writes both as escapes (whole emoji are written as they are), so an
 * escape in the body is always one of the two — unless its own backslash is escaped, which means someone typed it.
 */
const UNSTORABLE = /(?<!\\)((?:\\\\)*)\\u(0000|d[89a-f][0-9a-f]{2})/gi;

export function storableBody(json: string): string {
  if (!json.includes("\\u")) return json;
  return json.replace(UNSTORABLE, (_m, slashes: string, code: string) => `${slashes}${code === "0000" ? "" : "\ufffd"}`);
}

/** `fetch` for the Supabase clients: JSON bodies are cleaned on their way out; files and everything else pass untouched. */
export const storableFetch: typeof fetch = (input, init) =>
  fetch(input, typeof init?.body === "string" ? { ...init, body: storableBody(init.body) } : init);
