/**
 * Fails when what every server function carries has grown (docs/performance.md, Server use). Vercel adds the files of
 * `instrumentation.ts` to each function, the proxy's in eight regions included, and stores them with every version it
 * keeps: one large library reached from there once made a version 329 MB instead of 67. Run after `next build`.
 */
import { readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";

const LIMIT_MB = 6;
const trace = resolve(import.meta.dirname, "../apps/web/.next/server/instrumentation.js.nft.json");
const files = JSON.parse(readFileSync(trace, "utf8")).files.map((f) => resolve(dirname(trace), f));
const sizes = files.map((path) => ({ path, stat: statSync(path, { throwIfNoEntry: false }) })).filter((f) => f.stat?.isFile());
const mb = sizes.reduce((sum, f) => sum + f.stat.size, 0) / 1024 ** 2;
if (mb > LIMIT_MB) {
  const largest = sizes.sort((a, b) => b.stat.size - a.stat.size).slice(0, 5);
  console.error(`Every server function would carry ${mb.toFixed(1)} MB because of instrumentation.ts (limit ${LIMIT_MB}). Largest files:`);
  for (const f of largest) console.error(`  ${(f.stat.size / 1024 ** 2).toFixed(1)} MB ${f.path}`);
  process.exit(1);
}
console.log(`Every server function carries ${mb.toFixed(1)} MB from instrumentation.ts (limit ${LIMIT_MB}).`);
