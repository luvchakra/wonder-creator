/**
 * What an unsaved piece of writing falls back on when the connection doesn't cooperate: when to try again, a request
 * that outlives the page, and a copy on this device.
 */

/** How long to wait before trying again: 2, 5, 15, then every 30 seconds. */
export const retryDelay = (tries: number): number => [2000, 5000, 15_000][tries] ?? 30_000;

/** Trying again can help: the server wasn't reached, was busy or broke. A refusal stays a refusal. */
export function worthRetrying(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status !== "number" || status >= 500 || status === 408 || status === 429;
}

export type LeaveRequest = { url: string; method: string; json: unknown };

/** Browsers refuse a keepalive request over 64 KB outright; a longer one is sent without it, and usually still arrives. */
const KEEPALIVE_MAX = 60_000;

/** One save fired as the page is hidden or left. True once the server has it. */
export async function sendOnLeave(r: LeaveRequest): Promise<boolean> {
  const body = JSON.stringify(r.json);
  const res = await fetch(r.url, { method: r.method, keepalive: new TextEncoder().encode(body).byteLength <= KEEPALIVE_MAX, headers: { "content-type": "application/json" }, body });
  if (!res.ok) throw Object.assign(new Error("Not saved."), { status: res.status });
  return true;
}

/** The fields a request writes, so a newer save of the same fields calls off the retries of an older one. */
const target = (r: LeaveRequest) => `${r.method} ${r.url} ${Object.keys((r.json ?? {}) as object).sort().join(",")}`;
const outstanding = new Map<string, symbol>();

/** A newer save of these fields is on its way: an older one still being retried must not land after it. */
export function supersede(r: LeaveRequest) {
  outstanding.delete(target(r));
}

/** The field is gone from the page (another page was opened), so its last words are sent from here, a few times if need be. */
export async function sendAfterLeaving(r: LeaveRequest, wait: (ms: number) => Promise<unknown> = (ms) => new Promise((done) => setTimeout(done, ms))): Promise<boolean> {
  const mine = Symbol();
  const key = target(r);
  outstanding.set(key, mine);
  for (let tries = 0; tries < 6 && outstanding.get(key) === mine; tries++) {
    try {
      await sendOnLeave(r);
      if (outstanding.get(key) === mine) outstanding.delete(key);
      return true;
    } catch (e) {
      if (!worthRetrying(e)) break;
      await wait(retryDelay(tries));
    }
  }
  if (outstanding.get(key) === mine) outstanding.delete(key);
  return false;
}

/* ---------------------------------------------------------------- A copy on this device */
export type DeviceDraft = { text: string; baseVersionId: string | null; at: string };
const draftKey = (artifactId: string) => `wc.studio.draft.${artifactId}`;

/** Kept only while the server doesn't have the words yet. */
export function keepDeviceDraft(artifactId: string, text: string, baseVersionId: string | null) {
  try {
    localStorage.setItem(draftKey(artifactId), JSON.stringify({ text, baseVersionId, at: new Date().toISOString() } satisfies DeviceDraft));
  } catch {
    /* storage full or blocked: the words are still in the editor, and the save is still retried */
  }
}

/** Lets the copy go; with `text`, only if these are still the words it holds (newer ones may have been written since). */
export function dropDeviceDraft(artifactId: string, text?: string) {
  try {
    if (text !== undefined && (JSON.parse(localStorage.getItem(draftKey(artifactId)) ?? "null") as DeviceDraft | null)?.text !== text) return;
    localStorage.removeItem(draftKey(artifactId));
  } catch {
    /* nothing was kept */
  }
}

/** The copy for this version, unless the server's draft is newer (written on another device since). */
export function readDeviceDraft(artifactId: string, baseVersionId: string | null, serverSavedAt?: string | null): DeviceDraft | null {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(artifactId)) ?? "null") as DeviceDraft | null;
    if (!d || typeof d.text !== "string" || d.baseVersionId !== baseVersionId) return null;
    return serverSavedAt && Date.parse(serverSavedAt) > Date.parse(d.at) ? null : d;
  } catch {
    return null;
  }
}
