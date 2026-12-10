"use client";
import { looksLikeBook } from "./formats";

/** A folder is walked this deep, and no further than this many files: a dropped library, not a dropped disk. */
const MAX_DEPTH = 3;
const MAX_FILES = 200;

type Entry = { isFile: boolean; isDirectory: boolean; name: string };
type FileEntry = Entry & { file: (ok: (f: File) => void, fail: (e: unknown) => void) => void };
type DirEntry = Entry & { createReader: () => { readEntries: (ok: (e: Entry[]) => void, fail: (e: unknown) => void) => void } };

/**
 * The files in a drop, with any dropped folders opened (books inside them only; the folder's other clutter is skipped).
 * Entries are taken while the drop event is still live — the browser empties `dataTransfer` once it returns.
 */
export function droppedFiles(dt: DataTransfer): Promise<File[]> {
  const files = Array.from(dt.files);
  const entries = Array.from(dt.items ?? [])
    .filter((i) => i.kind === "file")
    .map((i) => (typeof i.webkitGetAsEntry === "function" ? (i.webkitGetAsEntry() as Entry | null) : null));
  if (!entries.some((e) => e?.isDirectory)) return Promise.resolve(files);
  return (async () => {
    const out: File[] = [];
    const walk = async (e: Entry, depth: number, inFolder: boolean): Promise<void> => {
      if (out.length >= MAX_FILES || e.name.startsWith(".")) return;
      if (e.isFile) {
        if (inFolder && !looksLikeBook(e.name)) return;
        const f = await new Promise<File | null>((ok) => (e as FileEntry).file(ok, () => ok(null)));
        if (f) out.push(f);
      } else if (e.isDirectory && depth < MAX_DEPTH) {
        const reader = (e as DirEntry).createReader();
        // readEntries hands a folder over in batches until it returns none.
        for (;;) {
          const batch = await new Promise<Entry[]>((ok) => reader.readEntries(ok, () => ok([])));
          if (!batch.length) break;
          for (const c of batch) await walk(c, depth + 1, true);
        }
      }
    };
    for (const e of entries) if (e) await walk(e, 0, false);
    return out;
  })();
}
