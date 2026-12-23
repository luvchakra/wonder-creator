import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { makeEpub } from "../../../../../tests/fixtures/books";
import { openZip } from "../video-books/zip";
import { BOOK_MAX_BYTES } from "./formats";
import { inspectBook, readDocx, readEpub, resolveIn, xmlText } from "./inspect";

const container = (opf = "content.opf") => strToU8(`<container><rootfiles><rootfile full-path="${opf}" media-type="application/oebps-package+xml"/></rootfiles></container>`);
const epub = (files: Record<string, Uint8Array | string>) =>
  zipSync({ mimetype: [strToU8("application/epub+zip"), { level: 0 }], ...Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v])) });
const quick = async <T>(work: () => T | Promise<T>): Promise<T> => {
  const t = performance.now();
  const out = await work();
  expect(performance.now() - t).toBeLessThan(3000);
  return out;
};

describe("books that lie about themselves", () => {
  it.each([
    ["a program named .epub", new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 255, 255])],
    ["a picture named .epub", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])],
    ["a plain zip named .epub", zipSync({ "a.txt": strToU8("hi") })],
    ["text with a NUL in it", new Uint8Array([104, 105, 0, 33])],
  ])("%s is refused", async (_what, bytes) => {
    await expect(inspectBook(bytes, "novel.epub")).rejects.toMatchObject({ code: "unsupported_media" });
  });
  it("an empty file, a copy-protected one and one byte too many are refused", async () => {
    await expect(inspectBook(new Uint8Array(), "a.pdf")).rejects.toMatchObject({ code: "validation" });
    await expect(inspectBook(makeEpub({ protected: true }), "a.epub")).rejects.toMatchObject({ code: "unsupported_media" });
    await expect(inspectBook(new Uint8Array(BOOK_MAX_BYTES + 1), "a.txt")).rejects.toMatchObject({ code: "payload_too_large" });
  });
  it("the bytes decide, not the name", async () => {
    expect((await inspectBook(makeEpub({ title: "Real" }), "liar.pdf")).format).toBe("epub");
    expect((await inspectBook(strToU8("Just words."), "liar.epub")).format).toBe("txt");
  });
  it("a PDF that is only a header is kept under its file name", async () => {
    expect(await inspectBook(strToU8("%PDF-1.7\nnothing else"), "half_a_book.pdf")).toMatchObject({ format: "pdf", title: "Half a book", author: null });
  });
  it("an EPUB cut in half doesn't crash the shelf", async () => {
    const whole = makeEpub({ title: "Whole" });
    const half = await inspectBook(whole.slice(0, Math.floor(whole.length / 2)), "cut.epub");
    expect(half).toMatchObject({ format: "epub", title: "Cut", cover: null });
  });
});

describe("what a book says about itself", () => {
  const opf = (meta: string, manifest = "") => epub({ "META-INF/container.xml": container(), "content.opf": `<package><metadata>${meta}</metadata><manifest>${manifest}</manifest></package>` });
  it("markup in a title never survives, however it is split up", () => {
    for (const t of ["<b>Tide</b>", "&lt;b&gt;Tide", "<![CDATA[<script>x</script>Tide]]>", "<scr<b></b>ipt>Tide"]) expect(readEpub(opf(`<dc:title>${t}</dc:title>`)).title).not.toMatch(/<script|<b>.*<\/b>/i);
    expect(xmlText("a<b")).toBe("ab");
  });
  it("numbers that aren't characters are dropped, so the title can be saved", () => {
    const t = xmlText("A&#0;&#xD83D;&#xDFFF;&#x110000;&#99999999999;&#x7f;B &#x1F30A; &bogus;");
    expect(t).toBe("A B 🌊 &bogus;");
    expect(t.isWellFormed()).toBe(true);
  });
  it("a cover outside the archive, on the web or not a picture is ignored", () => {
    for (const href of ["../../../etc/passwd", "file:///etc/passwd", "https://evil.example/c.png", "data:image/png;base64,AAAA", "%2e%2e/%2e%2e/x.png", "missing.png", ""])
      expect(readEpub(opf("<dc:title>T</dc:title>", `<item id="cover" properties="cover-image" href="${href}" media-type="image/png"/>`)).cover).toBeNull();
    expect(readEpub(epub({ "META-INF/container.xml": container(), "x.html": "<script>1</script>", "content.opf": '<package><manifest><item id="cover" properties="cover-image" href="x.html" media-type="text/html"/></manifest></package>' })).cover).toBeNull();
  });
  it("paths can't climb out", () => {
    expect(resolveIn("OPS/content.opf", "../cover.png")).toBe("cover.png");
    for (const out of ["../../cover.png", "a/../../../b", "javascript:alert(1)", "#only"]) expect(resolveIn("OPS/content.opf", out)).toBeNull();
    expect(resolveIn("OPS/content.opf", "%E0%A4%A")).toBe("OPS/%E0%A4%A"); // broken escapes stay as written
  });
  it("missing or pointless parts read as nothing", () => {
    for (const files of [{}, { "META-INF/container.xml": "<container/>" }, { "META-INF/container.xml": container("nowhere.opf") }] as Array<Parameters<typeof epub>[0]>) expect(readEpub(epub(files))).toMatchObject({ title: "", author: null, cover: null });
    expect(readDocx(zipSync({ "docProps/core.xml": strToU8("<not xml") }))).toEqual({ title: "", author: null });
    expect(readDocx(strToU8("not a zip"))).toEqual({ title: "", author: null });
  });
  it("a zip entry claiming gigabytes is never unpacked", async () => {
    const b = epub({ "META-INF/container.xml": container(), "content.opf": "<package><dc:title>Bomb</dc:title></package>" });
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 0; i < b.length - 4; i++) if (v.getUint32(i, true) === 0x02014b50) v.setUint32(i + 24, 0x7fffffff, true);
    expect(await quick(() => readEpub(b))).toMatchObject({ title: "", cover: null });
  });
  it.each(["<", "<title>", "<title ", "<item ", "<![CDATA[", "&#", "<meta name='cover'"])("a megabyte of %j is read in no time", async (piece) => {
    const body = piece.repeat(Math.ceil(1_000_000 / piece.length));
    await quick(() => readEpub(epub({ "META-INF/container.xml": container(), "content.opf": `<package><dc:title>${body}</dc:title>${body}</package>` })));
    await quick(() => xmlText(body));
  });
});

describe("saved reference books (.zip)", () => {
  const bytes = () => zipSync({ "book.json": strToU8('{"a":1}'.repeat(40)), "files/1.jpg": [new Uint8Array([1, 2, 3]), { level: 0 }] });
  const open = (b: Uint8Array) => openZip(new Blob([b as Uint8Array<ArrayBuffer>]));
  const find = (b: Uint8Array, sig: number) => {
    const v = new DataView(b.buffer);
    for (let i = b.length - 4; i >= 0; i--) if (v.getUint32(i, true) === sig) return { v, at: i };
    throw new Error("not found");
  };
  it("a directory that points outside the file, or claims too many files, is refused", async () => {
    for (const [offset, value, size] of [[16, 0xfffffff0, 4], [12, 0xfffffff0, 4], [10, 6000, 2], [10, 3, 2]] as const) {
      const b = bytes();
      const { v, at } = find(b, 0x06054b50);
      if (size === 4) v.setUint32(at + offset, value, true);
      else v.setUint16(at + offset, value, true);
      await expect(open(b)).rejects.toThrow("saved reference book");
    }
  });
  it("an entry with a wrong size, method or place is refused when read", async () => {
    // The last directory entry is the stored picture.
    for (const [offset, value] of [[24, 9], [10, 99], [42, 7], [42, 0xfffffff0], [20, 1]] as const) {
      const b = bytes();
      const { v, at } = find(b, 0x02014b50);
      if (offset === 10) v.setUint16(at + offset, value, true);
      else v.setUint32(at + offset, value, true);
      await expect((await open(b)).get("files/1.jpg")!.read()).rejects.toThrow("saved reference book");
    }
  });
  it("damaged compressed data is an error, not a book", async () => {
    const b = bytes();
    b.fill(0xff, 45, 60);
    await expect((await open(b)).get("book.json")!.read()).rejects.toThrow();
  });
  it("nothing, and random bytes, are refused", async () => {
    for (const b of [new Uint8Array(), new Uint8Array(21), new Uint8Array(70_000).map((_, i) => (i * 31) % 251)]) await expect(open(b)).rejects.toThrow("saved reference book");
  });
});
