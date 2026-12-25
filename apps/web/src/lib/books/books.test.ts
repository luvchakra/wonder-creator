import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeDocx, makeEpub, makePdf } from "../../../../../tests/fixtures/books";
import { smtpSink } from "../smtp-sink.testing";
import { attachmentName, chooseBooks, effectiveKindleStatus, looksLikeBook, kindleAddress, kindleErrorMessage, kindleMaxBytes, sizeLabel, titleFromFilename } from "./formats";
import { textBlocks } from "./flow";
import { inspectBook, readEpub, resolveIn, xmlText } from "./inspect";
import { kindleSender, sendToKindle } from "./kindle-mail";

const cover = () => sharp({ create: { width: 60, height: 90, channels: 3, background: "#8b5cf6" } }).png().toBuffer();

describe("choosing what to add", () => {
  it("knows a book by its name, any case", () => {
    expect(["a.epub", "B.PDF", "c.docx", "d.rtf", "e.txt"].every(looksLikeBook)).toBe(true);
    expect(["photo.jpg", "notes", "book.epub.zip", ".DS_Store"].some(looksLikeBook)).toBe(false);
  });
  it("keeps books, names what isn't one, and stops at the limit", () => {
    const f = (name: string) => ({ name });
    expect(chooseBooks([f("a.pdf"), f("cat.png")])).toEqual({ books: [f("a.pdf")], problems: ["“cat.png” isn't a book file. Add EPUB, PDF, Word, RTF or text files."] });
    const many = chooseBooks([f("x.zip"), f("y.mp3"), ...Array.from({ length: 5 }, (_, i) => f(`${i}.epub`))], 3);
    expect(many.books.map((b) => b.name)).toEqual(["0.epub", "1.epub", "2.epub"]);
    expect(many.problems).toEqual(["2 files weren't book files and were left out. Add EPUB, PDF, Word, RTF or text files.", "Only the first 3 books were added. Add the rest in another go."]);
  });
});

describe("Kindle addresses and limits", () => {
  it("accepts only Send to Kindle addresses, tidied", () => {
    expect(kindleAddress("  Asha_42@Kindle.com ")).toBe("asha_42@kindle.com");
    expect(kindleAddress("asha@free.kindle.com")).toBe("asha@free.kindle.com");
    for (const bad of ["asha@gmail.com", "asha@kindle.com.evil.example", "a b@kindle.com", "@kindle.com", "asha@kindle.com\nBcc: x@y.z", "", null, undefined]) expect(kindleAddress(bad)).toBeNull();
  });
  it("uses Amazon's 50 MB unless the mailbox takes less", () => {
    expect(kindleMaxBytes({})).toBe(50 * 1024 * 1024);
    expect(kindleMaxBytes({ KINDLE_MAX_ATTACHMENT_MB: "20" })).toBe(20 * 1024 * 1024);
    for (const junk of ["0", "-3", "900", "lots"]) expect(kindleMaxBytes({ KINDLE_MAX_ATTACHMENT_MB: junk })).toBe(50 * 1024 * 1024);
  });
  it("a send that never reported back counts as failed after ten minutes", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    expect(effectiveKindleStatus("sending", "2026-12-05T11:55:00Z", now)).toBe("sending");
    expect(effectiveKindleStatus("sending", "2026-12-05T11:40:00Z", now)).toBe("failed");
    expect(effectiveKindleStatus("sending", null, now)).toBe("failed");
    expect(effectiveKindleStatus("sent", null, now)).toBe("sent");
  });
  it("names files and sizes for people", () => {
    expect(titleFromFilename("C:\\books\\the_sea__the_sea.epub")).toBe("The sea the sea");
    expect(titleFromFilename(".epub")).toBe("Untitled book");
    expect(attachmentName('Sea: "A/B" <draft>\r\nBcc: x', "epub")).toBe("Sea A B draft Bcc x.epub");
    expect(attachmentName("   ", "pdf")).toBe("Book.pdf");
    expect(sizeLabel(900)).toBe("1 KB");
    expect(sizeLabel(2.34 * 1024 * 1024)).toBe("2.3 MB");
    expect(kindleErrorMessage("too_large", 20 * 1024 * 1024)).toContain("20 MB");
  });
});

describe("reading what a book says about itself", () => {
  it("an EPUB: format from the bytes, title, author and cover from its package", async () => {
    const png = new Uint8Array(await cover());
    const book = await inspectBook(makeEpub({ title: "Tide & Salt", author: "Asha Rao", cover: png }), "whatever.pdf");
    expect(book).toMatchObject({ format: "epub", mime: "application/epub+zip", title: "Tide & Salt", author: "Asha Rao" });
    expect(book.cover && Buffer.from(book.cover).equals(Buffer.from(png))).toBe(true);
    expect(book.sha256).toMatch(/^[0-9a-f]{64}$/);
    // The older way of naming a cover works too; no cover is fine.
    expect(readEpub(makeEpub({ cover: png, epub2Cover: true })).cover).not.toBeNull();
    expect(readEpub(makeEpub()).cover).toBeNull();
  });
  it("a PDF and a Word document give their title and author; a text file takes its name", async () => {
    expect(await inspectBook(makePdf(2, { title: "A Field Guide to Light", author: "Ben Okafor" }), "x.pdf")).toMatchObject({ format: "pdf", title: "A Field Guide to Light", author: "Ben Okafor", cover: null });
    expect(await inspectBook(makeDocx({ title: "Notes from the Seawall", author: "Cara Lim" }), "notes.docx")).toMatchObject({ format: "docx", title: "Notes from the Seawall", author: "Cara Lim" });
    expect(await inspectBook(new TextEncoder().encode("Call me Ishmael.\n\nSome years ago…"), "moby_dick.txt")).toMatchObject({ format: "txt", title: "Moby dick", author: null });
    expect(await inspectBook(new TextEncoder().encode("{\\rtf1\\ansi Hello}"), "letter.rtf")).toMatchObject({ format: "rtf", title: "Letter" });
  });
  it("refuses what isn't a book, an empty file, and a copy-protected EPUB", async () => {
    await expect(inspectBook(new Uint8Array(await cover()), "cover.epub")).rejects.toMatchObject({ code: "unsupported_media" });
    await expect(inspectBook(new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]), "book.txt")).rejects.toMatchObject({ code: "unsupported_media" });
    await expect(inspectBook(new Uint8Array(0), "a.txt")).rejects.toMatchObject({ code: "validation" });
    await expect(inspectBook(makeEpub({ protected: true }), "locked.epub")).rejects.toMatchObject({ code: "unsupported_media" });
  });
  it("never follows a path out of the archive, and returns only plain text", () => {
    expect(resolveIn("OEBPS/content.opf", "images/cover.png")).toBe("OEBPS/images/cover.png");
    expect(resolveIn("OEBPS/content.opf", "../cover%20art.png")).toBe("cover art.png");
    expect(resolveIn("content.opf", "../../etc/passwd")).toBeNull();
    expect(resolveIn("OEBPS/content.opf", "https://example.com/x.png")).toBeNull();
    expect(xmlText("<b>Tide</b> &amp; <i>Salt</i> &#8212; &#x41;<script>x</script>")).toBe("Tide & Salt — Ax");
    expect(xmlText("a".repeat(500)).length).toBe(200);
    expect(xmlText("<scr<b>ipt>alert(1)</scr</b>ipt>")).toBe("iptalert(1)ipt");
  });
  it("splits a text file into paragraphs", () => {
    expect(textBlocks("One\nstill one.\r\n\r\nTwo.\n\n\n\nThree.").map((b) => b.text)).toEqual(["One still one.", "Two.", "Three."]);
    expect(textBlocks("line a\nline b\n").map((b) => b.text)).toEqual(["line a", "line b"]);
  });
});

describe("Send to Kindle", () => {
  afterEach(() => vi.restoreAllMocks());
  const env = (port: number, extra: Record<string, string> = {}) => ({ SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port), SMTP_USER: "connect@wonderapps.example", SMTP_PASS: "secret", ...extra });
  const book = { to: "asha@kindle.com", title: "Tide & Salt", format: "epub" as const, bytes: makeEpub() };

  it("the sender is the mailbox, or KINDLE_FROM_EMAIL; none without a mailbox", () => {
    expect(kindleSender({})).toBeNull();
    expect(kindleSender(env(25))).toBe("connect@wonderapps.example");
    expect(kindleSender(env(25, { KINDLE_FROM_EMAIL: " Books@Wonderapps.example " }))).toBe("books@wonderapps.example");
    expect(kindleSender(env(25, { KINDLE_FROM_EMAIL: "Books <books@x.example>" }))).toBe("connect@wonderapps.example");
  });

  it("emails the book as an attachment named after its title, to the Kindle address only", async () => {
    const sink = await smtpSink();
    try {
      expect(await sendToKindle(book, env(sink.port))).toEqual({ sent: true });
      expect(sink.seen.rcpt).toEqual(["RCPT TO:<asha@kindle.com>"]);
      expect(sink.seen.mailFrom).toContain("<connect@wonderapps.example>");
      expect(sink.seen.data).toContain("Content-Type: application/epub+zip");
      // Nothing but the book: no logo, no HTML.
      expect(sink.seen.data.match(/^Content-Disposition:/gm)).toHaveLength(1);
      expect(sink.seen.data).not.toMatch(/image\/png|text\/html/);
      expect(sink.seen.data).toMatch(/filename="?Tide & Salt\.epub"?/);
      expect(sink.seen.data).toContain("Content-Transfer-Encoding: base64");
    } finally {
      sink.close();
    }
  });

  it("says why it didn't send, without sending: no address, no mailbox, too large, a refusing mailbox", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await sendToKindle({ ...book, to: "asha@gmail.com" }, env(1))).toEqual({ sent: false, error: "no_address" });
    expect(await sendToKindle(book, {})).toEqual({ sent: false, error: "not_connected" });
    expect(await sendToKindle({ ...book, bytes: new Uint8Array(1024 * 1024 + 1) }, env(1, { KINDLE_MAX_ATTACHMENT_MB: "1" }))).toEqual({ sent: false, error: "too_large" });
    const sink = await smtpSink({ rejectAuth: true });
    try {
      expect(await sendToKindle(book, env(sink.port))).toEqual({ sent: false, error: "send_failed" });
      expect(sink.seen.data).toBe("");
    } finally {
      sink.close();
    }
  });
});
