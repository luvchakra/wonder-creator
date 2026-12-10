import { describe, expect, it } from "vitest";
import { packBlocks, sectionsOf, unpackBlocks } from "./flow";
describe("sectionsOf", () => {
  const p = (n: number) => ({ kind: "p" as const, text: "x".repeat(n) });
  const h = (t: string) => ({ kind: "h1" as const, text: t });
  it("starts a section at each chapter and covers every block once, in order", () => {
    const blocks = [h("One"), p(2000), h("Two"), p(2000), h("Three"), p(100)];
    const s = sectionsOf(blocks);
    expect(s.map((x) => [x.start, x.end])).toEqual([[0, 2], [2, 4], [4, 6]]);
    expect(s[1]!.off).toBe(s[0]!.len);
  });
  it("keeps a short chapter with the next, and splits a very long one", () => {
    expect(sectionsOf([h("A"), p(100), h("B"), p(100)])).toHaveLength(1);
    const long = Array.from({ length: 100 }, () => p(1000));
    const s = sectionsOf(long);
    expect(s.length).toBeGreaterThan(2);
    expect(s.every((x) => x.len < 40_000)).toBe(true);
    expect(s[s.length - 1]!.end).toBe(100);
  });
});

describe("packBlocks", () => {
  it("round-trips a book", () => {
    const blocks = [{ kind: "h1" as const, text: "One" }, { kind: "p" as const, text: "Words, words." }, { kind: "h2" as const, text: "Part" }, { kind: "p" as const, text: "" }];
    expect(unpackBlocks(packBlocks(blocks))).toEqual(blocks);
    expect(unpackBlocks(packBlocks([]))).toEqual([]);
  });
});
