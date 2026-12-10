"use client";

/**
 * The reader's cache on this device (docs/books.md › Reader › Opening fast): a book's file and its reflowed pages,
 * kept in IndexedDB so a book opens again without downloading or re-reading it. A book's file never changes (a new
 * file is a new book), so an entry is keyed by the book and checked against its size and the reflow version. Only
 * the few most recently opened books are kept. Everything here is best effort: a private window, a full disk or an
 * old browser simply means no cache.
 */
const DB = "wc-books";
// Files are big (up to 50 MB): keep three. Reflowed pages are small: keep a dozen.
const KEEP: Record<CacheStore, number> = { files: 3, reflow: 12 };
export type CacheStore = "files" | "reflow";

interface Entry<T> {
  id: string;
  version: string;
  at: number;
  value: T;
}

let opening: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        for (const s of ["files", "reflow"]) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T | null>((resolve) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });

/** The cached value for this book, if it was stored for the same version. */
export async function cacheGet<T>(store: CacheStore, id: string, version: string): Promise<T | null> {
  try {
    const d = await db();
    if (!d) return null;
    const entry = (await done(d.transaction(store).objectStore(store).get(id))) as Entry<T> | undefined | null;
    if (!entry || entry.version !== version) return null;
    // Remember it as recently read, without waiting.
    void cacheTouch(store, entry);
    return entry.value;
  } catch {
    return null;
  }
}

async function cacheTouch<T>(store: CacheStore, entry: Entry<T>) {
  try {
    const d = await db();
    d?.transaction(store, "readwrite").objectStore(store).put({ ...entry, at: Date.now() });
  } catch {
    /* best effort */
  }
}

/** Keep a value for this book, and let go of all but the most recently read books. */
export async function cachePut<T>(store: CacheStore, id: string, version: string, value: T): Promise<void> {
  try {
    const d = await db();
    if (!d) return;
    const os = d.transaction(store, "readwrite").objectStore(store);
    await done(os.put({ id, version, at: Date.now(), value } satisfies Entry<T>));
    const all = ((await done(d.transaction(store).objectStore(store).getAll())) ?? []) as Entry<unknown>[];
    const old = all.sort((a, b) => b.at - a.at).slice(KEEP[store]);
    if (old.length) {
      const w = d.transaction(store, "readwrite").objectStore(store);
      for (const e of old) w.delete(e.id);
    }
  } catch {
    /* a full disk or a private window: no cache */
  }
}

/** Forget one book on this device (it was removed from the shelf). */
export async function cacheForget(id: string): Promise<void> {
  try {
    const d = await db();
    if (!d) return;
    const tx = d.transaction(["files", "reflow"], "readwrite");
    tx.objectStore("files").delete(id);
    tx.objectStore("reflow").delete(id);
  } catch {
    /* best effort */
  }
}

/** Forget every book on this device (signing out: the next person on this device never sees them). */
export async function clearBookCache(): Promise<void> {
  try {
    const d = await db();
    d?.close();
    opening = null;
    if (typeof indexedDB !== "undefined") indexedDB.deleteDatabase(DB);
  } catch {
    /* best effort */
  }
}
