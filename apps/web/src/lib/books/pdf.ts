"use client";
import { inkBoxes, type Box } from "./page-trim";
import type { TextPage } from "./pdf-reflow";

/**
 * PDF pages in the browser (the reader, and a first-page cover at upload). pdf.js is loaded only when a PDF is on
 * screen; it parses on the main thread here, which a book-sized file handles without a separate worker bundle.
 */
export interface PdfDoc {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
  destroy(): Promise<void>;
}
interface PdfViewport {
  width: number;
  height: number;
  convertToViewportPoint(x: number, y: number): number[];
}
export interface PdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
}
interface PdfPage {
  getViewport(o: { scale: number }): PdfViewport;
  getTextContent(): Promise<{ items: PdfTextItem[] }>;
  render(o: { canvasContext: CanvasRenderingContext2D; viewport: PdfViewport; canvas?: HTMLCanvasElement }): { promise: Promise<void>; cancel(): void };
}

export async function openPdf(bytes: Uint8Array): Promise<PdfDoc> {
  const { getDocumentProxy } = await import("unpdf");
  const doc = (await getDocumentProxy(bytes)) as unknown as Omit<PdfDoc, "destroy"> & { destroy?: () => Promise<void> };
  return { numPages: doc.numPages, getPage: (n) => doc.getPage(n), destroy: async () => void (await doc.destroy?.()) };
}

/** Draw page `n` (from 1) into `canvas`, `cssWidth` CSS pixels wide, sharp on dense screens. Returns the CSS height. */
export async function renderPdfPage(doc: PdfDoc, n: number, canvas: HTMLCanvasElement, cssWidth: number, maxScale = 3): Promise<number> {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const ratio = Math.min(typeof window === "undefined" ? 1 : window.devicePixelRatio || 1, 2);
  const scale = Math.min((cssWidth / base.width) * ratio, maxScale * ratio);
  const viewport = page.getViewport({ scale });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const cssHeight = (viewport.height / viewport.width) * cssWidth;
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return cssHeight;
}

/** Where the ink is on page `n`, measured on a small drawing (see `page-trim.ts`). Null for a blank page. */
export async function pageInk(doc: PdfDoc, n: number): Promise<{ full: Box; body: Box } | null> {
  const canvas = document.createElement("canvas");
  await renderPdfPage(doc, n, canvas, 300, 1);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  return inkBoxes(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
}

/**
 * The page's words as invisible, selectable text over its drawing, so a word can be pressed and looked up. `scale` is
 * CSS px per PDF point for the whole page; `dx`, `dy` move it by the trimmed margin. Each run is stretched to the width
 * the PDF gives it, so a selection covers the word drawn underneath.
 */
export async function pdfTextLayer(doc: PdfDoc, n: number, layer: HTMLElement, scale: number, dx: number, dy: number): Promise<void> {
  const page = await doc.getPage(n);
  const viewport = page.getViewport({ scale });
  const { items } = await page.getTextContent();
  const measure = document.createElement("canvas").getContext("2d");
  const spans: HTMLSpanElement[] = [];
  for (const it of items) {
    const str = it.str ?? "";
    const tr = it.transform;
    if (!str.trim() || !tr || tr.length < 6) continue;
    const size = Math.hypot(tr[2]!, tr[3]!) * scale;
    if (size < 2) continue;
    const [x, y] = viewport.convertToViewportPoint(tr[4]!, tr[5]!) as [number, number];
    const span = document.createElement("span");
    span.textContent = str;
    span.style.cssText = `left:${x - dx}px;top:${y - dy - size * 0.86}px;font-size:${size}px`;
    if (measure && it.width) {
      measure.font = `${size}px sans-serif`;
      const w = measure.measureText(str).width;
      if (w > 0) span.style.transform = `scaleX(${(it.width * scale) / w})`;
    }
    spans.push(span);
  }
  layer.replaceChildren(...spans);
}

/**
 * Every page's text runs, for reflowing (see `pdf-reflow.ts`). Positions are in points from the page's top-left.
 * It gives the page back to the browser every few pages (unless `pause` is false, in a worker), so reading stays smooth
 * while a long book is read in the background, and reports how far it has got. `from`..`to` (from 1) limit the pages.
 */
export async function pdfTextPages(doc: PdfDoc, onProgress?: (fraction: number) => void, signal?: AbortSignal, range?: { from: number; to: number; pause?: boolean }): Promise<TextPage[]> {
  const pages: TextPage[] = [];
  const from = range?.from ?? 1;
  const to = Math.min(doc.numPages, range?.to ?? doc.numPages);
  const pause = range?.pause ?? true;
  let lastYield = performance.now();
  for (let n = from; n <= to; n++) {
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    const runs = [];
    for (const it of items) {
      const tr = it.transform;
      if (!it.str || !tr || tr.length < 6) continue;
      const [x, y] = vp.convertToViewportPoint(tr[4]!, tr[5]!) as [number, number];
      runs.push({ str: it.str, x, y, size: Math.hypot(tr[2]!, tr[3]!), width: it.width ?? 0 });
    }
    pages.push({ width: vp.width, height: vp.height, runs });
    if (performance.now() - lastYield > 24) {
      onProgress?.((n - from + 1) / (to - from + 1));
      if (pause) await new Promise((r) => setTimeout(r, 0));
      lastYield = performance.now();
    }
  }
  onProgress?.(1);
  return pages;
}

/** The first page as a small picture, for a PDF's cover. Null when it can't be drawn. */
export async function pdfCover(file: File): Promise<Blob | null> {
  try {
    const doc = await openPdf(new Uint8Array(await file.arrayBuffer()));
    try {
      const canvas = document.createElement("canvas");
      await renderPdfPage(doc, 1, canvas, 480, 1);
      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    } finally {
      await doc.destroy();
    }
  } catch {
    return null;
  }
}
