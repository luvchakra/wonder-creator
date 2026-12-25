"use client";

/**
 * Recordings that haven't reached the server yet, kept in this browser (IndexedDB) from the moment a save starts until
 * it succeeds, so closing the sheet, reloading or losing the connection never loses one (docs/home-quick-capture.md).
 * Each belongs to the account that recorded it: signing in as someone else on the same device neither shows nor sends
 * it. Signing out keeps it (it exists nowhere else); deleting the account removes it.
 */
const DB = "wc-recordings";
const STORE = "recordings";
/** Sent on `window` when a recording is kept or let go. */
export const KEPT_EVENT = "wc:recordings";

export interface KeptRecording {
  owner: string;
  clientId: string;
  type: string;
  seconds: number;
  bytes: ArrayBuffer;
}

export const keptKey = (owner: string, clientId: string) => `${owner}:${clientId}`;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("blocked"));
  });
}

/** One transaction; settles once it is really on disk. */
async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = d.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    d.close();
  }
}

const own = (owner: string) => IDBKeyRange.bound(`${owner}:`, `${owner}:\uffff`);
const changed = () => window.dispatchEvent(new Event(KEPT_EVENT));

/** False when this browser can't keep it (a private window, a full disk): the recording is then only in memory. */
export async function keepRecording(r: KeptRecording): Promise<boolean> {
  if (!r.owner) return false;
  try {
    await run("readwrite", (s) => s.put(r, keptKey(r.owner, r.clientId)));
    changed();
    return true;
  } catch {
    return false;
  }
}

export async function readRecording(owner: string, clientId: string): Promise<KeptRecording | null> {
  try {
    return ((await run("readonly", (s) => s.get(keptKey(owner, clientId)))) as KeptRecording | undefined) ?? null;
  } catch {
    return null;
  }
}

/** The ids of this account's recordings still waiting here (never reads the sound itself). */
export async function keptRecordings(owner: string): Promise<string[]> {
  if (!owner) return [];
  try {
    return (await run("readonly", (s) => s.getAllKeys(own(owner)))).map((k) => String(k).slice(owner.length + 1));
  } catch {
    return [];
  }
}

export async function forgetRecording(owner: string, clientId: string): Promise<void> {
  try {
    await run("readwrite", (s) => s.delete(keptKey(owner, clientId)));
    changed();
  } catch {
    /* nothing was kept */
  }
}

/** The account is gone: so is everything of theirs here. */
export async function forgetAllRecordings(owner: string): Promise<void> {
  try {
    await run("readwrite", (s) => s.delete(own(owner)));
  } catch {
    /* nothing was kept */
  }
}
