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
  value: T;
}
// When each entry was last read, kept apart from the (large) values so that remembering a read or choosing what to let
// go of never reads or writes a whole book again.
interface Seen {
  key: string;
  store: CacheStore;
  id: string;
  at: number;
}
const STORES: CacheStore[] = ["files", "reflow"];

let opening: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 2);
      req.onupgradeneeded = () => {
        const d = req.result;
        // Version 1 kept the time inside each value: start afresh (it is only a cache).
        for (const s of Array.from(d.objectStoreNames)) d.deleteObjectStore(s);
        for (const s of STORES) d.createObjectStore(s, { keyPath: "id" });
        d.createObjectStore("seen", { keyPath: "key" });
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
const seen = (store: CacheStore, id: string): Seen => ({ key: `${store}:${id}`, store, id, at: Date.now() });

/** The cached value for this book, if it was stored for the same version. */
export async function cacheGet<T>(store: CacheStore, id: string, version: string): Promise<T | null> {
  try {
    const d = await db();
    if (!d) return null;
    const entry = (await done(d.transaction(store).objectStore(store).get(id))) as Entry<T> | undefined | null;
    if (!entry || entry.version !== version) return null;
    // Remember it as recently read, without waiting.
    try {
      d.transaction("seen", "readwrite").objectStore("seen").put(seen(store, id));
    } catch {
      /* best effort */
    }
    return entry.value;
  } catch {
    return null;
  }
}

/** Keep a value for this book, and let go of all but the most recently read books. */
export async function cachePut<T>(store: CacheStore, id: string, version: string, value: T): Promise<void> {
  try {
    const d = await db();
    if (!d) return;
    const tx = d.transaction([store, "seen"], "readwrite");
    tx.objectStore("seen").put(seen(store, id));
    await done(tx.objectStore(store).put({ id, version, value } satisfies Entry<T>));
    const all = (((await done(d.transaction("seen").objectStore("seen").getAll())) ?? []) as Seen[]).filter((e) => e.store === store);
    const old = all.sort((a, b) => b.at - a.at).slice(KEEP[store]);
    if (old.length) {
      const w = d.transaction([store, "seen"], "readwrite");
      for (const e of old) {
        w.objectStore(store).delete(e.id);
        w.objectStore("seen").delete(e.key);
      }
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
    const tx = d.transaction([...STORES, "seen"], "readwrite");
    for (const s of STORES) {
      tx.objectStore(s).delete(id);
      tx.objectStore("seen").delete(`${s}:${id}`);
    }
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
