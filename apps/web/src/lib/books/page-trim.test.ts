import { describe, expect, it } from "vitest";
import { FULL_PAGE, fitWidth, inkBounds, inkBoxes, trimFor, typicalBox } from "./page-trim";

/** A white w×h page with black ink in [x0, x1) × [y0, y1). */
function page(w: number, h: number, ...inks: ([number, number, number, number] | null)[]) {
  const d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const ink of inks) {
    if (!ink) continue;
    const [x0, y0, x1, y1] = ink;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) d.set([0, 0, 0, 255], (y * w + x) * 4);
  }
  return d;
}

describe("PDF page trimming", () => {
  it("finds where the ink is, and nothing on a blank page", () => {
    expect(inkBounds(page(100, 200, [10, 40, 90, 160]), 100, 200)).toEqual({ x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.8 });
    expect(inkBounds(page(10, 10, null), 10, 10)).toBeNull();
  });

  it("leaves a page number or running head in the margin out of the text block, but keeps a chapter title", () => {
    // Text 20–80%, a running head at 5%, a page number at 92% (each one thin line).
    const furnished = inkBoxes(page(100, 1000, [10, 200, 90, 800], [40, 50, 60, 60], [48, 920, 52, 930]), 100, 1000);
    expect(furnished?.body).toEqual({ x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.8 });
    expect(furnished?.full).toEqual({ x0: 0.1, y0: 0.05, x1: 0.9, y1: 0.93 });
    // A tall chapter title above the text stays part of it.
    expect(inkBoxes(page(100, 1000, [10, 300, 90, 800], [30, 150, 70, 190]), 100, 1000)?.body.y0).toBe(0.15);
  });

  it("uses the book's typical text block so the text keeps one size, widened so nothing is cut", () => {
    const typical = typicalBox([{ x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.8 }, { x0: 0.12, y0: 0.2, x1: 0.88, y1: 0.5 }, { x0: 0.1, y0: 0.22, x1: 0.9, y1: 0.8 }, null]);
    expect(typical).toEqual({ x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.8 });
    // A short page (end of a chapter) keeps the typical block; a page with ink beyond it grows to hold it.
    expect(trimFor(typical, { x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.4 }, 0)).toEqual({ x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.8 });
    expect(trimFor(typical, { x0: 0.05, y0: 0.2, x1: 0.9, y1: 0.85 }, 0)).toEqual({ x0: 0.05, y0: 0.2, x1: 0.9, y1: 0.85 });
  });

  it("shows the whole page when trimming would save almost nothing", () => {
    expect(trimFor(null, { x0: 0, y0: 0.01, x1: 1, y1: 0.99 })).toEqual(FULL_PAGE);
    expect(trimFor(null, null)).toEqual(FULL_PAGE);
  });

  it("fits with one scale: as large as fits, filling a phone's width rather than shrinking the words", () => {
    // A 0.65-wide block on a 390×756 phone fills the width (its height, 600, fits).
    expect(fitWidth(0.65, 1, 390, 756)).toBe(390);
    // A tall block on a phone would shrink below 85% of the width: fill the width and scroll instead.
    expect(fitWidth(0.4, 1, 390, 756)).toBe(390);
    // On a wide screen the whole block is in view.
    expect(fitWidth(0.65, 1, 1200, 800)).toBe(520);
  });
});
