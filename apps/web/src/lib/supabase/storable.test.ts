import { afterEach, describe, expect, it, vi } from "vitest";
import { storableBody, storableFetch } from "./storable";

const through = (v: unknown) => JSON.parse(storableBody(JSON.stringify(v)));

describe("storableBody", () => {
  it("drops NULs and replaces half characters, wherever they are", () => {
    expect(through({ a: "x\u0000y", b: ["\ud83d", { c: "tail \ude00" }] })).toEqual({ a: "xy", b: ["\ufffd", { c: "tail \ufffd" }] });
    expect(through("\u0000\u0000\ud800\u0000")).toBe("\ufffd");
  });
  it("a title cut through an emoji is saved without the half", () => {
    expect(through(`${"a".repeat(79)}😀`.slice(0, 80))).toBe(`${"a".repeat(79)}\ufffd`);
  });
  it("leaves everything else exactly as it was, typed escapes included", () => {
    for (const s of ["😀 whole", "\\u0000 typed", "\\\\ud83d", "C:\\users\\ud800", "line\nbreak \u001f", "गोवा", ""]) expect(through(s)).toBe(s);
    expect(through("\\\u0000")).toBe("\\");
  });
  it("a megabyte of backslashes doesn't slow it down", () => {
    const s = "\\".repeat(1_000_000);
    const t = performance.now();
    expect(through(s)).toBe(s);
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe("storableFetch", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("cleans text bodies and passes files through untouched", async () => {
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", async (_u: unknown, init?: RequestInit) => (sent.push(init?.body), new Response()));
    const file = new Uint8Array([0, 1, 2]);
    await storableFetch("https://x", { method: "POST", body: JSON.stringify({ a: "\u0000" }) });
    await storableFetch("https://x", { method: "POST", body: file });
    await storableFetch("https://x");
    expect(sent).toEqual(['{"a":""}', file, undefined]);
  });
});
