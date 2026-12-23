/**
 * Reads a .zip a piece at a time, straight from the file on the device: a saved reference book can be a few hundred MB of
 * clips, more than a phone can hold in memory at once. Only what `saved-book.ts` needs: stored and deflated entries, no
 * encryption, no zip64. Sizes come from the directory and are enforced while unpacking, so a crafted file can't swell.
 */
const END = 0x06054b50;
const DIR = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX_ENTRIES = 5000;

export interface ZipEntry {
  size: number;
  read: () => Promise<Blob>;
}
const bad = () => new Error("That file isn’t a saved reference book.");
const view = async (b: Blob) => new DataView(await b.arrayBuffer());

export async function openZip(file: Blob): Promise<Map<string, ZipEntry>> {
  // The end record is last, before a comment of up to 64 KB.
  const tail = await view(file.slice(Math.max(0, file.size - 65_557)));
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== END) at--;
  if (at < 0) throw bad();
  const count = tail.getUint16(at + 10, true);
  const dirSize = tail.getUint32(at + 12, true);
  const dirStart = tail.getUint32(at + 16, true);
  if (count > MAX_ENTRIES || dirStart + dirSize > file.size) throw bad();
  const dir = await view(file.slice(dirStart, dirStart + dirSize));
  const out = new Map<string, ZipEntry>();
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== DIR) throw bad();
    const method = dir.getUint16(p + 10, true);
    const packed = dir.getUint32(p + 20, true);
    const size = dir.getUint32(p + 24, true);
    const nameLength = dir.getUint16(p + 28, true);
    const next = p + 46 + nameLength + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
    const start = dir.getUint32(p + 42, true);
    if (next > dir.byteLength) throw bad();
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLength));
    out.set(name, { size, read: () => unpack(file, start, packed, size, method) });
    p = next;
  }
  return out;
}

async function unpack(file: Blob, start: number, packed: number, size: number, method: number): Promise<Blob> {
  const head = await view(file.slice(start, start + 30));
  if (head.byteLength < 30 || head.getUint32(0, true) !== LOCAL) throw bad();
  const from = start + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const data = file.slice(from, from + packed);
  if (method === 0) {
    if (data.size !== size) throw bad();
    return data;
  }
  if (method !== 8) throw bad();
  const reader = data.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: BlobPart[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.byteLength;
    if (got > size) {
      await reader.cancel();
      throw bad();
    }
    parts.push(value);
  }
  if (got !== size) throw bad();
  return new Blob(parts);
}
