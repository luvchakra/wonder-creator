"use client";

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
}
interface PdfPage {
  getViewport(o: { scale: number }): PdfViewport;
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
