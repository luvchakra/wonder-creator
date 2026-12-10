"use client";
import type { PackedBlocks } from "./flow";
import type { ReflowJob, ReflowReply } from "./reflow.worker";

/**
 * Reflow a PDF in background workers (see `reflow.worker.ts`): one per spare core, up to four, fewer for a very large
 * file since each holds its own copy. Resolves with the blocks (packed), or null when the PDF has no real text (a scan).
 * Rejects when workers can't run here, so the caller can fall back to reading on the page.
 */
export function reflowInWorkers(bytes: Uint8Array, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<PackedBlocks | null> {
  if (typeof Worker === "undefined") return Promise.reject(new Error("no workers"));
  const cores = typeof navigator !== "undefined" && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2;
  const cap = bytes.byteLength > 60 * 1024 * 1024 ? 2 : bytes.byteLength > 25 * 1024 * 1024 ? 3 : 4;
  const of = Math.max(1, Math.min(cap, cores - 1));
  return new Promise((resolve, reject) => {
    const workers: Worker[] = [];
    const done = new Array<number>(of).fill(0);
    const total = new Array<number>(of).fill(0);
    const stop = () => workers.forEach((w) => w.terminate());
    const fail = () => {
      stop();
      reject(new Error("reflow failed"));
    };
    signal.addEventListener("abort", fail, { once: true });
    try {
      const channels = Array.from({ length: of - 1 }, () => new MessageChannel());
      for (let index = 0; index < of; index++) {
        const w = new Worker(new URL("./reflow.worker.ts", import.meta.url), { type: "module", name: "book-reflow" });
        workers.push(w);
        w.onerror = fail;
        w.onmessage = (e: MessageEvent<ReflowReply>) => {
          const m = e.data;
          // pdf.js inside the worker announces itself too: only this file's own messages count.
          if (!m || typeof m !== "object" || !("kind" in m)) return;
          if (m.kind === "progress") {
            done[index] = m.done;
            total[index] = m.total;
            const all = total.reduce((a, b) => a + b, 0);
            if (total.every((t) => t > 0) && all) onProgress(Math.min(0.99, done.reduce((a, b) => a + b, 0) / all));
          } else if (m.kind === "done") {
            stop();
            signal.removeEventListener("abort", fail);
            resolve(m.blocks);
          } else if (m.kind === "error") fail();
        };
        // Each worker gets its own copy of the file to read.
        const copy = bytes.slice().buffer;
        const job: ReflowJob = index === 0 ? { bytes: copy, index, of, ports: channels.map((c) => c.port2) } : { bytes: copy, index, of, port: channels[index - 1]!.port1 };
        const transfer: Transferable[] = [copy, ...(index === 0 ? channels.map((c) => c.port2) : [channels[index - 1]!.port1])];
        w.postMessage(job, transfer);
      }
    } catch {
      fail();
    }
  });
}
