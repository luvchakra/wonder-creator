/// <reference lib="webworker" />
/**
 * Reflowing a PDF away from the page (docs/books.md › Reader › Opening fast). Several of these share a book: each one
 * reads its own slice of the pages and makes them into lines; the first ("lead") gathers every slice over the message
 * ports it was given and sets the whole book as headings and paragraphs. Reading stays smooth meanwhile, and a long
 * book is read several times faster on a phone with several cores. Only plain text comes back.
 */
import { packBlocks, type PackedBlocks } from "./flow";
import { openPdf, pdfTextPages } from "./pdf";
import { hasReadableLines, pageLines, reflowLines, type PageLines } from "./pdf-reflow";

export type ReflowJob = { bytes: ArrayBuffer; index: number; of: number; port?: MessagePort; ports?: MessagePort[] };
export type ReflowReply = { kind: "progress"; done: number; total: number } | { kind: "done"; blocks: PackedBlocks | null } | { kind: "error" };
type Slice = { index: number; pages: PageLines[] } | { index: number; failed: true };

const post = (m: ReflowReply) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

async function slice(bytes: ArrayBuffer, index: number, of: number): Promise<PageLines[]> {
  const doc = await openPdf(new Uint8Array(bytes));
  try {
    const from = Math.floor((doc.numPages * index) / of) + 1;
    const to = Math.floor((doc.numPages * (index + 1)) / of);
    const total = to - from + 1;
    const pages = await pdfTextPages(doc, (f) => post({ kind: "progress", done: Math.round(f * total), total }), undefined, { from, to, pause: false });
    return pages.map(pageLines);
  } finally {
    await doc.destroy();
  }
}

self.onmessage = async (e: MessageEvent<ReflowJob>) => {
  // Only the page that started this worker can message it; still, accept nothing from another origin, and only a job.
  if (e.origin && e.origin !== self.location.origin) return;
  if (!e.data || !(e.data.bytes instanceof ArrayBuffer) || !Number.isInteger(e.data.index) || !Number.isInteger(e.data.of)) return;
  const { bytes, index, of, port, ports = [] } = e.data;
  if (index > 0) {
    try {
      port?.postMessage({ index, pages: await slice(bytes, index, of) } satisfies Slice);
    } catch {
      port?.postMessage({ index, failed: true } satisfies Slice);
    }
    return;
  }
  try {
    const others = ports.map((p) => new Promise<Slice>((resolve) => (p.onmessage = (m: MessageEvent<Slice>) => resolve(m.data))));
    const mine = await slice(bytes, 0, of);
    const rest = await Promise.all(others);
    if (rest.some((s) => "failed" in s)) return post({ kind: "error" });
    const pages = [mine, ...rest.sort((a, b) => a.index - b.index).map((s) => ("pages" in s ? s.pages : []))].flat();
    post({ kind: "done", blocks: hasReadableLines(pages) ? packBlocks(reflowLines(pages)) : null });
  } catch {
    post({ kind: "error" });
  }
};
