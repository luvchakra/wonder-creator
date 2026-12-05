/**
 * Plain words out of a text file or a Word document, for the reader (docs/books.md › Reader). Only text ever leaves
 * here — headings and paragraphs as strings — so nothing in the file can run or style the page.
 */
export interface FlowBlock {
  kind: "h1" | "h2" | "p";
  text: string;
}

/** The most blocks one book puts on the page (a very long text still opens, and says it was cut short). */
export const FLOW_MAX_BLOCKS = 20_000;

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
