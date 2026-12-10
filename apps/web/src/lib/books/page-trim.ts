/**
 * Trimming a PDF page's empty margins (docs/books.md › Reader › PDF). A phone shows a page's words, not its paper: the
 * reader finds where the ink is and fits that to the screen, scaled evenly so nothing is stretched. The trim is the
 * book's typical text block (the median over a few sample pages), widened for any page whose ink goes beyond it, so
 * the text stays the same size from page to page and nothing is ever cut off.
 */

/** A rectangle as fractions of the page (0–1): left, top, right, bottom. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export const FULL_PAGE: Box = { x0: 0, y0: 0, x1: 1, y1: 1 };

/**
 * Where the ink is on a rendered page (RGBA pixels), or null for a blank page. Near-white counts as paper.
 * `full` holds every mark. `body` leaves out page furniture: a single thin line (a page number, a running head) in the
 * outer margin, set apart from the text by a clear gap. A chapter title is taller and sits lower, so it stays.
 */
export function inkBoxes(data: ArrayLike<number>, width: number, height: number, threshold = 232): { full: Box; body: Box } | null {
  const lo = new Int32Array(height).fill(width);
  const hi = new Int32Array(height).fill(-1);
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const i = row + x * 4;
      if ((data[i + 3] ?? 255) < 16) continue;
      if ((data[i] ?? 255) < threshold || (data[i + 1] ?? 255) < threshold || (data[i + 2] ?? 255) < threshold) {
        if (x < lo[y]!) lo[y] = x;
        if (x > hi[y]!) hi[y] = x;
      }
    }
  }
  // Runs of inked rows; gaps shorter than a line's leading join them.
  const join = Math.max(1, Math.round(height * 0.012));
  const bands: [number, number][] = [];
  for (let y = 0; y < height; y++) {
    if (hi[y]! < 0) continue;
    const last = bands[bands.length - 1];
    if (last && y - last[1] <= join) last[1] = y;
    else bands.push([y, y]);
  }
  if (!bands.length) return null;
  const box = (from: number, to: number): Box => {
    let x0 = width;
    let x1 = -1;
    for (let y = bands[from]![0]; y <= bands[to]![1]; y++) {
      if (hi[y]! < 0) continue;
      x0 = Math.min(x0, lo[y]!);
      x1 = Math.max(x1, hi[y]!);
    }
    return { x0: x0 / width, y0: bands[from]![0] / height, x1: (x1 + 1) / width, y1: (bands[to]![1] + 1) / height };
  };
  const furniture = (b: [number, number], gap: number, edge: boolean) => edge && (b[1] - b[0] + 1) / height <= 0.022 && gap / height >= 0.025;
  let from = 0;
  let to = bands.length - 1;
  if (to > from && furniture(bands[from]!, bands[from + 1]![0] - bands[from]![1], bands[from]![1] / height <= 0.18)) from++;
  if (to > from && furniture(bands[to]!, bands[to]![0] - bands[to - 1]![1], bands[to]![0] / height >= 0.82)) to--;
  return { full: box(0, bands.length - 1), body: box(from, to) };
}

/** Every mark on a rendered page, or null for a blank page. */
export function inkBounds(data: ArrayLike<number>, width: number, height: number, threshold = 232): Box | null {
  return inkBoxes(data, width, height, threshold)?.full ?? null;
}

const median = (ns: number[]) => {
  const s = [...ns].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** The book's typical text block: the median of each edge over the sample pages that have ink. */
export function typicalBox(boxes: (Box | null)[]): Box | null {
  const b = boxes.filter((x): x is Box => !!x);
  if (!b.length) return null;
  return { x0: median(b.map((x) => x.x0)), y0: median(b.map((x) => x.y0)), x1: median(b.map((x) => x.x1)), y1: median(b.map((x) => x.y1)) };
}

/**
 * The part of this page to show: the book's typical block, widened to hold this page's own ink, with a little air
 * around it. A trim that would save almost nothing (a full-bleed page, a cover) shows the whole page instead.
 */
export function trimFor(typical: Box | null, own: Box | null, air = 0.025): Box {
  const base = typical ?? own;
  if (!base) return FULL_PAGE;
  const b = own ? { x0: Math.min(base.x0, own.x0), y0: Math.min(base.y0, own.y0), x1: Math.max(base.x1, own.x1), y1: Math.max(base.y1, own.y1) } : base;
  const box = { x0: Math.max(0, b.x0 - air), y0: Math.max(0, b.y0 - air), x1: Math.min(1, b.x1 + air), y1: Math.min(1, b.y1 + air) };
  if ((box.x1 - box.x0) * (box.y1 - box.y0) > 0.92) return FULL_PAGE;
  return box;
}

/**
 * How wide (CSS px) to draw the trimmed block in a `w`×`h` space: as large as fits, one scale for both directions.
 * On a narrow screen a tall block fills the width and scrolls rather than shrink its words below `minFill` of that.
 */
export function fitWidth(blockW: number, blockH: number, w: number, h: number, minFill = 0.85): number {
  if (blockW <= 0 || blockH <= 0 || w <= 0 || h <= 0) return 0;
  const contain = Math.min(w, (h * blockW) / blockH);
  return w < 640 && contain < w * minFill ? w : Math.floor(contain);
}
