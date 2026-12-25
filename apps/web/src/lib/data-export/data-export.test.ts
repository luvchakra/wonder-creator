import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { FILE_KEY, fileKey, filesIn, nameInZip, partHref, planParts, type OwnFile } from "./plan";
import { streamOf, zipBytes, type ZipEntry } from "./zip";

const file = (n: number, over: Partial<OwnFile> = {}): OwnFile => ({
  id: `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`,
  bucket: "creator-media", path: `c/${n}`, mime_type: "image/jpeg", size_bytes: 10, original_filename: `photo ${n}.jpg`, security_status: "clean",
  created_at: `2026-12-01T10:00:${String(Math.floor(n / 3)).padStart(2, "0")}+00:00`, ...over,
});

describe("parts", () => {
  const files = Array.from({ length: 25 }, (_, i) => file(i));
  it("put every clean file in exactly one part, in any order they were read", () => {
    const parts = planParts([...files].reverse(), 70, 100);
    expect(parts.map((p) => p.files)).toEqual([7, 7, 7, 4]);
    expect(parts.flatMap((p) => filesIn(files, p)).map((f) => f.id)).toEqual(files.map((f) => f.id));
    expect(planParts(files, 1e9, 10).map((p) => p.files)).toEqual([10, 10, 5]);
  });
  it("keep their files when others are added or deleted meanwhile", () => {
    const parts = planParts(files, 70);
    const later = [...files.filter((f) => f !== files[2] && f !== files[6]), file(90)];
    expect(filesIn(later, parts[1])).toEqual(filesIn(files, parts[1]));
  });
  it("a file larger than a part still comes, and held files don't", () => {
    expect(planParts([file(1, { size_bytes: 500 }), file(2)], 70).map((p) => p.files)).toEqual([1, 1]);
    const held = [file(1, { security_status: "quarantined" })];
    expect(planParts(held)).toEqual([{ part: 1, files: 0, bytes: 0, after: null, upto: null }]);
    expect(filesIn(held, { after: null, upto: fileKey(file(9)) })).toEqual([]);
  });
  it("links carry places the route accepts", () => {
    const q = new URL(partHref(planParts(files, 70)[1]), "https://x.test").searchParams;
    expect(q.get("part")).toBe("2");
    expect(q.get("after")).toMatch(FILE_KEY);
    expect(q.get("upto")).toMatch(FILE_KEY);
    expect("2026-12-25T05:37:18.123456+00:00_" + files[0].id).toMatch(FILE_KEY);
  });
});

describe("names in the .zip", () => {
  it("keep the creator's name and never leave the folder", () => {
    expect(nameInZip(file(1))).toBe("files/2026-12/photo 1-00000001.jpg");
    expect(nameInZip(file(1, { original_filename: null, mime_type: "audio/webm" }))).toBe("files/2026-12/audio-00000001.webm");
    expect(nameInZip(file(1, { original_filename: "../../etc/passwd" }))).toBe("files/2026-12/passwd-00000001.jpg");
    expect(nameInZip(file(1, { original_filename: "..\\..\\a:b.JPG" }))).toBe("files/2026-12/ab-00000001.JPG");
    expect(nameInZip(file(1, { original_filename: "दादी का घर.mov", mime_type: "video/quicktime" }))).toBe("files/2026-12/दादी का घर-00000001.mov");
  });
});

async function* list<T>(...xs: T[]) {
  yield* xs;
}
const read = async (s: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(s).arrayBuffer());

describe("the .zip", () => {
  it("opens to the same bytes", async () => {
    const photo = crypto.getRandomValues(new Uint8Array(60_000));
    const entries = list<ZipEntry>({ name: "data.json", chunks: list(new TextEncoder().encode("{}")) }, { name: "files/दादी.jpg", packed: true, chunks: list(photo.slice(0, 7), photo.slice(7)) }, { name: "empty.txt", chunks: list<Uint8Array>() });
    const out = unzipSync(await read(streamOf(zipBytes(entries), () => {})));
    expect(strFromU8(out["data.json"])).toBe("{}");
    expect(out["files/दादी.jpg"]).toEqual(photo);
    expect(out["empty.txt"]).toHaveLength(0);
  });
  it("breaks off when something can't be read", async () => {
    async function* broken() {
      yield new Uint8Array([1]);
      throw new Error("gone");
    }
    const seen: unknown[] = [];
    await expect(read(streamOf(zipBytes(list<ZipEntry>({ name: "a", chunks: broken() })), (e) => seen.push(e)))).rejects.toThrow("gone");
    expect(seen).toHaveLength(1);
  });
});
