import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropDeviceDraft, keepDeviceDraft, readDeviceDraft, retryDelay, sendAfterLeaving, sendOnLeave, supersede, worthRetrying } from "./keep-words";

const req = { url: "/api/v1/materials/1", method: "PATCH", json: { textContent: "words" } };
const now = async () => undefined;

describe("saving again", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => vi.stubGlobal("fetch", (fetchMock = vi.fn())));
  afterEach(() => vi.unstubAllGlobals());

  it("waits longer each time, up to 30 seconds", () => {
    expect([0, 1, 2, 3, 50].map(retryDelay)).toEqual([2000, 5000, 15_000, 30_000, 30_000]);
  });
  it("tries again after a dropped connection or a server fault, not after a refusal", () => {
    expect(worthRetrying(new TypeError("Failed to fetch"))).toBe(true);
    expect(worthRetrying({ status: 503 })).toBe(true);
    expect(worthRetrying({ status: 429 })).toBe(true);
    expect(worthRetrying({ status: 422 })).toBe(false);
  });
  it("keeps sending what was left behind until it lands", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValue({ ok: true });
    expect(await sendAfterLeaving(req, now)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it("stops at a refusal", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404 });
    expect(await sendAfterLeaving(req, now)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("never lands after a newer save of the same fields", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    expect(await sendAfterLeaving(req, async () => supersede({ ...req, json: { textContent: "newer" } }))).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("doesn't ask the browser to hold a long text it would refuse to hold", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    await sendOnLeave(req);
    await sendOnLeave({ ...req, json: { textContent: "क".repeat(30_000) } });
    expect(fetchMock.mock.calls.map((c) => (c[1] as RequestInit).keepalive)).toEqual([true, false]);
  });
});

describe("the copy on this device", () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("comes back for the same version, until the server has the words", () => {
    keepDeviceDraft("a", "lost words", "v1");
    expect(readDeviceDraft("a", "v1")?.text).toBe("lost words");
    expect(readDeviceDraft("a", "v2")).toBeNull();
    expect(readDeviceDraft("b", "v1")).toBeNull();
    dropDeviceDraft("a", "older words");
    expect(readDeviceDraft("a", "v1")?.text).toBe("lost words");
    dropDeviceDraft("a", "lost words");
    expect(readDeviceDraft("a", "v1")).toBeNull();
  });
  it("gives way to a newer draft from another device", () => {
    keepDeviceDraft("a", "old", null);
    expect(readDeviceDraft("a", null, new Date(Date.now() + 60_000).toISOString())).toBeNull();
    expect(readDeviceDraft("a", null, new Date(Date.now() - 60_000).toISOString())?.text).toBe("old");
  });
});
