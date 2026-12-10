/**
 * Plain words out of a text file or a Word document, for the reader (docs/books.md › Reader). Only text ever leaves
 * here — headings and paragraphs as strings — so nothing in the file can run or style the page.
 */
export interface FlowBlock {
  kind: "h1" | "h2" | "p";
  text: string;
}

/** The most blocks one book puts on the page (a very long text still opens; only one section of it is laid out at a time). */
export const FLOW_MAX_BLOCKS = 200_000;

export function textBlocks(text: string): FlowBlock[] {
  const clean = text.replace(/\r\n?/g, "\n").replace(/^﻿/, "");
  // Paragraphs are separated by blank lines; a file without any uses one line per paragraph.
  const parts = /\n\s*\n/.test(clean) ? clean.split(/\n\s*\n+/).map((p) => p.replace(/\s*\n\s*/g, " ")) : clean.split("\n");
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, FLOW_MAX_BLOCKS)
    .map((t) => ({ kind: "p" as const, text: t }));
}

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

/** Paragraphs and headings from a Word document's main part (`word/document.xml`, already parsed). */
export function docxBlocks(doc: Document): FlowBlock[] {
  const out: FlowBlock[] = [];
  const paragraphs = doc.getElementsByTagNameNS(W, "p");
  for (let i = 0; i < paragraphs.length && out.length < FLOW_MAX_BLOCKS; i++) {
    const p = paragraphs[i]!;
    let text = "";
    const walk = (n: Element) => {
      for (const c of Array.from(n.children)) {
        if (c.namespaceURI === W && c.localName === "t") text += c.textContent ?? "";
        else if (c.namespaceURI === W && (c.localName === "tab" || c.localName === "br" || c.localName === "cr")) text += " ";
        // Deleted text (tracked changes) and field codes are not what the page says.
        else if (c.namespaceURI === W && (c.localName === "del" || c.localName === "instrText" || c.localName === "pPr")) continue;
        else walk(c);
      }
    };
    walk(p);
    text = text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const style = p.getElementsByTagNameNS(W, "pStyle")[0]?.getAttributeNS(W, "val") ?? "";
    out.push({ kind: /^(title|heading1)$/i.test(style) ? "h1" : /^(subtitle|heading[2-6])$/i.test(style) ? "h2" : "p", text });
  }
  return out;
}

/**
 * A long book is set one section at a time (a chapter, or about thirty pages of a chapter that runs on): laying out a
 * whole seven-book collection at once takes seconds on a phone and makes every page turn heavy. Places in the book are
 * counted in characters, so progress, the slider and the saved place are the same whichever section is on screen.
 */
const SECTION_CHARS = 30_000;
const MIN_CHAPTER_CHARS = 1_500;
export interface Section {
  start: number;
  end: number;
  off: number;
  len: number;
}
export function sectionsOf(blocks: FlowBlock[]): Section[] {
  const out: Section[] = [];
  let cur: Section = { start: 0, end: 0, off: 0, len: 0 };
  blocks.forEach((b, i) => {
    const chapter = b.kind === "h1" && cur.len >= MIN_CHAPTER_CHARS;
    if (i > cur.start && (chapter || (cur.len >= SECTION_CHARS && b.kind !== "p") || cur.len >= SECTION_CHARS * 1.3)) {
      out.push(cur);
      cur = { start: i, end: i, off: cur.off + cur.len, len: 0 };
    }
    cur.end = i + 1;
    cur.len += b.text.length + 1;
  });
  out.push(cur);
  return out;
}

/**
 * Blocks packed into two strings, for handing a whole book between threads or to this device's cache: tens of
 * thousands of small objects take far longer to copy than two long strings.
 */
export interface PackedBlocks {
  kinds: string;
  text: string;
}
const KIND_CODE = { p: "p", h1: "1", h2: "2" } as const;
const SEP = "\u0001";
export function packBlocks(blocks: FlowBlock[]): PackedBlocks {
  return { kinds: blocks.map((b) => KIND_CODE[b.kind]).join(""), text: blocks.map((b) => b.text.replaceAll(SEP, " ")).join(SEP) };
}
export function unpackBlocks(packed: PackedBlocks): FlowBlock[] {
  if (!packed.kinds) return [];
  const texts = packed.text.split(SEP);
  return texts.map((text, i) => ({ kind: packed.kinds[i] === "1" ? "h1" : packed.kinds[i] === "2" ? "h2" : "p", text }));
}
