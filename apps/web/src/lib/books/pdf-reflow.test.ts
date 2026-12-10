import { describe, expect, it } from "vitest";
import { hasReadableLines, hasReadableText, linesOf, pageLines, reflow, reflowLines, type TextPage, type TextRun } from "./pdf-reflow";

/** A Letter page set like a novel: 11pt body on 15pt leading, 72pt margins, 432pt measure; each line one or more runs. */
function page(lines: { text: string; indent?: boolean; short?: boolean; size?: number; gapBefore?: number }[], extras: TextRun[] = []): TextPage {
  let y = 100;
  const runs: TextRun[] = [];
  for (const l of lines) {
    y += l.gapBefore ?? 15;
    const size = l.size ?? 11;
    const x = 72 + (l.indent ? 18 : 0);
    const width = l.short ? 150 : 540 - x;
    // Split the line into two runs to check they are joined with a space.
    const mid = l.text.indexOf(" ", l.text.length >> 1);
    if (mid > 0) {
      runs.push({ str: l.text.slice(0, mid), x, y, size, width: width / 2 - 2 });
      runs.push({ str: l.text.slice(mid + 1), x: x + width / 2 + 2, y, size, width: width / 2 - 2 });
    } else runs.push({ str: l.text, x, y, size, width });
  }
  return { width: 612, height: 792, runs: [...runs, ...extras] };
}
const folio = (n: number): TextRun => ({ str: String(n), x: 300, y: 760, size: 9, width: 10 });
const head: TextRun = { str: "THE HARBOUR", x: 260, y: 50, size: 9, width: 80 };

describe("Reflowing a PDF's words", () => {
  it("joins the runs of a baseline into one line, with a space between words", () => {
    const lines = linesOf(page([{ text: "When the harbour woke that morning" }]));
    expect(lines.map((l) => l.text)).toEqual(["When the harbour woke that morning"]);
  });

  it("finds paragraphs by indent and short last lines, keeps headings, leaves out page numbers and running heads", () => {
    const blocks = reflow([
      page(
        [
          { text: "Chapter One", size: 20 },
          { text: "When the harbour woke on that grey Tuesday there was", gapBefore: 40 },
          { text: "nothing about the sky to suggest that strange things would" },
          { text: "soon be happening.", short: true },
          { text: "Mira hummed as she picked out her most sensible coat, and", indent: true },
          { text: "the gulls argued over the night's last scraps. She walked the sea-" },
        ],
        [folio(1), head],
      ),
      page([{ text: "wall twice before she let herself look at the letter again.", short: true }, { text: "Nothing like it had ever been seen.", indent: true, short: true }], [folio(2), head]),
    ]);
    expect(blocks).toEqual([
      { kind: "h1", text: "Chapter One" },
      { kind: "p", text: "When the harbour woke on that grey Tuesday there was nothing about the sky to suggest that strange things would soon be happening." },
      { kind: "p", text: "Mira hummed as she picked out her most sensible coat, and the gulls argued over the night's last scraps. She walked the seawall twice before she let herself look at the letter again." },
      { kind: "p", text: "Nothing like it had ever been seen." },
    ]);
  });

  it("puts a drop cap back at the start of its word, and the lines beside it stay text", () => {
    // "S" set three lines tall beside "eamus dressed…", its baseline on the third line.
    const runs: TextRun[] = [
      { str: "PROFESSOR UMBRIDGE", x: 72, y: 120, size: 20, width: 260 },
      { str: "eamus dressed at top speed next morning and left the", x: 110, y: 170, size: 11, width: 430 },
      { str: "dormitory before Harry had even put on his socks. And", x: 110, y: 185, size: 11, width: 430 },
      { str: "S", x: 72, y: 200, size: 46, width: 30 },
      { str: "then he was gone, the door swinging behind him as he", x: 110, y: 200, size: 11, width: 430 },
      { str: "went, and nobody said a word about it at breakfast.", x: 72, y: 215, size: 11, width: 400 },
    ];
    const blocks = reflow([{ width: 612, height: 792, runs }]);
    expect(blocks).toEqual([
      { kind: "h1", text: "PROFESSOR UMBRIDGE" },
      { kind: "p", text: "Seamus dressed at top speed next morning and left the dormitory before Harry had even put on his socks. And then he was gone, the door swinging behind him as he went, and nobody said a word about it at breakfast." },
    ]);
  });

  it("only reflows a book with real text on most pages, so a scanned book keeps its pages", () => {
    const words = page([{ text: "x".repeat(250) }]);
    const scan: TextPage = { width: 612, height: 792, runs: [] };
    expect(hasReadableText([words, words, scan])).toBe(true);
    expect(hasReadableText([scan, scan, words])).toBe(false);
    expect(hasReadableText([])).toBe(false);
  });
});

describe("reflowLines", () => {
  it("gives the same book from lines made apart (in workers) as from whole pages", () => {
    const page = (y0: number) => ({ width: 400, height: 600, runs: Array.from({ length: 20 }, (_, i) => ({ str: `Line ${i} of some words that run to the margin here`, x: i % 5 === 0 ? 70 : 50, y: y0 + i * 14, size: 10, width: 300 })) });
    const pages = [page(60), page(60), page(60)];
    expect(reflowLines(pages.map(pageLines))).toEqual(reflow(pages));
    expect(hasReadableLines(pages.map(pageLines))).toBe(hasReadableText(pages));
  });
});
