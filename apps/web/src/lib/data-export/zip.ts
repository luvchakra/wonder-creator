import { Zip, ZipDeflate } from "fflate";

export interface ZipEntry {
  name: string;
  /** Photos and recordings are already compressed: packing them again only takes time. */
  packed?: boolean;
  chunks: AsyncIterable<Uint8Array>;
}

/** A .zip written as it is sent: only the piece in hand is in memory, and it waits for a slow reader. */
export async function* zipBytes(entries: AsyncIterable<ZipEntry>): AsyncGenerator<Uint8Array> {
  let out: Uint8Array[] = [];
  let failed: Error | null = null;
  const zip = new Zip((err, chunk) => {
    if (err) failed = err;
    else out.push(chunk);
  });
  const take = () => {
    if (failed) throw failed;
    const ready = out;
    out = [];
    return ready;
  };
  for await (const e of entries) {
    // Level 0 rather than "stored": some unzippers can't open a stored file whose size comes after it.
    const file = new ZipDeflate(e.name, { level: e.packed ? 0 : 6 });
    zip.add(file);
    for await (const c of e.chunks) {
      file.push(c);
      yield* take();
    }
    file.push(new Uint8Array(0), true);
    yield* take();
  }
  zip.end();
  yield* take();
}

/** An error part-way breaks the download off, so a broken file is never mistaken for a whole one. */
export function streamOf(bytes: AsyncGenerator<Uint8Array>, onError: (e: unknown) => void): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const { value, done } = await bytes.next();
        if (done) c.close();
        else c.enqueue(value);
      } catch (e) {
        onError(e);
        c.error(e);
      }
    },
    async cancel() {
      await bytes.return(undefined);
    },
  });
}
