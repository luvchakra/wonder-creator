import type { FlowBlock } from "./flow";

/**
 * A PDF's words, reflowed (docs/books.md › Reader › PDF): the way a Kindle treats a book, the text is taken out of its
 * fixed pages and set again as the reader's own pages, so it fills any screen from top to bottom and follows the
 * chosen text size. Only plain text leaves here. Page numbers and running heads are left out; headings are kept by
 * their larger type; paragraphs are found by indents, gaps and short last lines, and joined across page breaks.
 */

/** One run of text on a page, in points from the top-left; `y` is the baseline. */
export interface TextRun {
  str: string;
  x: number;
  y: number;
  size: number;
  width: number;
}
export interface TextPage {
  width: number;
  height: number;
  runs: TextRun[];
}

export interface Line {
  text: string;
  x0: number;
  x1: number;
  y: number;
  size: number;
}

const median = (ns: number[]) => {
  if (!ns.length) return 0;
  const s = [...ns].sort((a, b) => a - b);
  return s[s.length >> 1]!;
};

/**
 * A drop cap: a chapter's first letter set several lines tall (one or two characters, far larger than the text
 * around it). It belongs at the start of the first line beside it, not on a line of its own.
 */
function isDropCap(r: TextRun, body: number): boolean {
  return r.size > body * 1.8 && /^[\p{P}]?\p{L}[\p{P}]?$/u.test(r.str.trim());
}

/** Runs on one baseline become a line, with spaces where the PDF left a gap; a drop cap rejoins its word. */
export function linesOf(page: TextPage): Line[] {
  const all = page.runs.filter((r) => r.str.length && r.size > 0);
  // The page's usual text size, by how much text is set in it.
  const weighted = all.flatMap((r) => Array<number>(Math.min(50, r.str.length)).fill(r.size));
  const body = median(weighted) || 0;
  const caps = all.filter((r) => isDropCap(r, body));
  const runs = all.filter((r) => !caps.includes(r)).sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: TextRun[][] = [];
  for (const r of runs) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0]!.y - r.y) < Math.min(row[0]!.size, r.size) * 0.45) row.push(r);
    else rows.push([r]);
  }
  const lines: Line[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let text = "";
    let end = -Infinity;
    for (const r of row) {
      const gap = r.x - end;
      if (text && gap > r.size * 0.12 && !/\s$/.test(text) && !/^\s/.test(r.str)) text += " ";
      text += r.str;
      end = Math.max(end, r.x + r.width);
    }
    text = text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    lines.push({ text, x0: row[0]!.x, x1: end, y: row[0]!.y, size: median(row.map((r) => r.size)) });
  }
  for (const cap of caps) {
    // The first line to its right, within its height.
    const next = lines.filter((l) => l.x0 >= cap.x + cap.width * 0.5 && l.y >= cap.y - cap.size * 1.15 && l.y <= cap.y + cap.size * 0.2).sort((a, b) => a.y - b.y);
    const beside = next[0];
    const letter = cap.str.trim();
    if (beside) {
      beside.text = letter + beside.text;
      // The lines set in beside the cap are not indented: they run on from the first.
      for (const l of next) l.x0 = Math.min(l.x0, cap.x);
    } else lines.push({ text: letter, x0: cap.x, x1: cap.x + cap.width, y: cap.y, size: cap.size });
  }
  return lines.sort((a, b) => a.y - b.y || a.x0 - b.x0);
}

/**
 * A page number or running head: a short line in the outer margin of the page, a bare number near the top or bottom,
 * or a short line that repeats on many pages near the top or bottom (a book or chapter title over every page).
 */
function isFurniture(l: Line, page: { height: number }, body: number, repeated: Set<string>): boolean {
  const edge = l.y < page.height * 0.2 || l.y > page.height * 0.8;
  if (edge && l.text.length <= 70 && repeated.has(furnitureKey(l.text))) return true;
  if (/^[\divxlc]{1,6}$/i.test(l.text)) return edge;
  return (l.y < page.height * 0.09 || l.y > page.height * 0.91) && l.text.length <= 70 && l.size <= body * 1.15;
}
const furnitureKey = (t: string) => t.replace(/\d+/g, "#").toLocaleLowerCase("en");

/** Short lines that appear on at least three pages and a quarter of them. */
function repeatedLines(pages: Line[][]): Set<string> {
  const seen = new Map<string, number>();
  for (const lines of pages) for (const k of new Set(lines.filter((l) => l.text.length <= 70).map((l) => furnitureKey(l.text)))) seen.set(k, (seen.get(k) ?? 0) + 1);
  const min = Math.max(3, Math.ceil(pages.length * 0.25));
  return new Set([...seen].filter(([, n]) => n >= min).map(([k]) => k));
}

const ENDS_SENTENCE = /[.!?:;"”’)\]…]$/;

/** Join a line onto the text before it: a word broken at the line's end is mended. */
function join(a: string, b: string): string {
  if (/\p{Ll}-$/u.test(a) && /^\p{Ll}/u.test(b)) return a.slice(0, -1) + b;
  return `${a} ${b}`;
}

/** A page as lines: the per-page half of reflowing, which can run on many pages at once in separate workers. */
export interface PageLines {
  width: number;
  height: number;
  lines: Line[];
}
export const pageLines = (p: TextPage): PageLines => ({ width: p.width, height: p.height, lines: linesOf(p) });

/** The book's words as headings and paragraphs. Pages with almost no text (pictures, scans) give nothing. */
export function reflow(pages: TextPage[]): FlowBlock[] {
  return reflowLines(pages.map(pageLines));
}

/** `reflow`, from pages already made into lines. */
export function reflowLines(pages: PageLines[]): FlowBlock[] {
  const perPage = pages.map((p) => ({ page: p, lines: p.lines }));
  const all = perPage.flatMap((p) => p.lines);
  const repeated = repeatedLines(perPage.map((p) => p.lines));
  const body = median(all.filter((l) => l.text.length > 30).map((l) => l.size)) || median(all.map((l) => l.size));
  // The usual distance between baselines of body text.
  const steps: number[] = [];
  for (const { lines } of perPage)
    for (let i = 1; i < lines.length; i++) {
      const d = lines[i]!.y - lines[i - 1]!.y;
      if (d > 0 && Math.abs(lines[i]!.size - body) < body * 0.15) steps.push(d);
    }
  const leading = median(steps) || body * 1.3;
  // The usual width of the text block: the widest body line of each page with several lines, in the middle.
  const widths = perPage
    .map(({ page, lines }) => lines.filter((l) => !isFurniture(l, page, body, repeated) && Math.abs(l.size - body) < body * 0.15))
    .filter((ls) => ls.length >= 4)
    .map((ls) => Math.max(...ls.map((l) => l.x1)) - Math.min(...ls.map((l) => l.x0)));
  const measure = median(widths) || Math.max(0, ...all.map((l) => l.x1 - l.x0));

  const out: FlowBlock[] = [];
  let open = false; // the last block is a paragraph that may continue
  for (const { page, lines: raw } of perPage) {
    const lines = raw.filter((l) => !isFurniture(l, page, body, repeated));
    if (!lines.length) continue;
    // The text block's left edge on this page (odd and even pages differ), and the book's usual measure.
    const bodyLines = lines.filter((l) => Math.abs(l.size - body) < body * 0.15);
    const left = Math.min(...(bodyLines.length ? bodyLines : lines).map((l) => l.x0));
    const right = left + measure;
    let prev: Line | null = null;
    for (const l of lines) {
      const heading = l.size > body * 1.25;
      if (heading) {
        const kind = l.size > body * 1.6 ? "h1" : "h2";
        const last = out[out.length - 1];
        // A heading set on two lines stays one heading.
        if (last && last.kind === kind && prev && prev.size > body * 1.25 && l.y - prev.y < l.size * 1.8) last.text = `${last.text} ${l.text}`;
        else out.push({ kind, text: l.text });
        open = false;
        prev = l;
        continue;
      }
      const indented = l.x0 > left + body * 0.9;
      const gap = prev ? l.y - prev.y > leading * 1.45 : false;
      const shortBefore = prev ? prev.x1 < right - body * 2.5 && ENDS_SENTENCE.test(prev.text) : false;
      const startsNew = prev ? indented || gap || shortBefore || prev.size > body * 1.25 : !open || indented;
      const last = out[out.length - 1];
      if (!startsNew && last && last.kind === "p") last.text = join(last.text, l.text);
      else out.push({ kind: "p", text: l.text });
      open = true;
      prev = l;
    }
    // A paragraph whose last line runs to the margin, or stops mid-sentence, carries on over the page break (unless
    // the next page starts with an indent).
    const last = out[out.length - 1];
    const full = !!prev && prev.x1 >= right - body * 2.5;
    open = !!last && last.kind === "p" && (full || !ENDS_SENTENCE.test(last.text));
  }
  return out;
}

/** Whether reflowing is worth it: real text on most pages (a scanned book has none, and keeps its pages). */
export function hasReadableText(pages: TextPage[]): boolean {
  if (!pages.length) return false;
  const withText = pages.filter((p) => p.runs.reduce((n, r) => n + r.str.trim().length, 0) > 200).length;
  return withText >= Math.max(1, Math.ceil(pages.length * 0.5));
}
export function hasReadableLines(pages: PageLines[]): boolean {
  if (!pages.length) return false;
  const withText = pages.filter((p) => p.lines.reduce((n, l) => n + l.text.length, 0) > 200).length;
  return withText >= Math.max(1, Math.ceil(pages.length * 0.5));
}
