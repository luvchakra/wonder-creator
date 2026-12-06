import { strToU8, zipSync } from "fflate";

/**
 * Small, real book files for tests (unit, RLS-free, and end-to-end): an EPUB with a cover, chapters and a contents
 * list; a PDF with as many pages as asked; a Word document. Built in memory — nothing is checked in as a binary.
 */

const LOREM =
  "The harbour woke slowly, the way it always did, one lamp and then another along the seawall. Nets hung drying in the first light and the gulls were already arguing about the day. She walked the length of the quay with her notebook under her arm, counting boats the way other people count sheep.";

export interface EpubOptions {
  title?: string;
  author?: string;
  chapters?: number;
  /** A cover picture (any image bytes); the package document marks it as the cover. */
  cover?: Uint8Array | null;
  /** EPUB 2 style cover: <meta name="cover"> instead of properties="cover-image". */
  epub2Cover?: boolean;
  /** Adds META-INF/rights.xml, the mark of a copy-protected book. */
  protected?: boolean;
  /** Paragraphs per chapter. */
  paragraphs?: number;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function makeEpub(o: EpubOptions = {}): Uint8Array {
  const title = o.title ?? "The Harbour at First Light";
  const author = o.author ?? "Asha Rao";
  const n = o.chapters ?? 3;
  const chapters = Array.from({ length: n }, (_, i) => ({ id: `ch${i + 1}`, file: `text/ch${i + 1}.xhtml`, title: `Chapter ${i + 1}` }));
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id">urn:uuid:00000000-0000-4000-8000-000000000001</dc:identifier>
    <dc:title>${esc(title)}</dc:title>
    <dc:creator>${esc(author)}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">2026-12-05T00:00:00Z</meta>
    ${o.cover && o.epub2Cover ? '<meta name="cover" content="cover-img"/>' : ""}
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="css" href="book.css" media-type="text/css"/>
    ${o.cover ? `<item id="cover-img" href="images/cover.png" media-type="image/png"${o.epub2Cover ? "" : ' properties="cover-image"'}/>` : ""}
    ${chapters.map((c) => `<item id="${c.id}" href="${c.file}" media-type="application/xhtml+xml"/>`).join("\n    ")}
  </manifest>
  <spine>
    ${chapters.map((c) => `<itemref idref="${c.id}"/>`).join("\n    ")}
  </spine>
</package>`;
  const nav = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head>
<body><nav epub:type="toc"><h1>Contents</h1><ol>${chapters.map((c) => `<li><a href="${c.file}">${c.title}</a></li>`).join("")}</ol></nav></body></html>`;
  const page = (c: (typeof chapters)[number], i: number) => `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${c.title}</title><link rel="stylesheet" type="text/css" href="../book.css"/></head>
<body><h1>${c.title}</h1>${Array.from({ length: o.paragraphs ?? 14 }, (_, p) => `<p>${i + 1}.${p + 1} ${LOREM}</p>`).join("")}
<script>document.title = "scripts must never run";</script></body></html>`;

  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {
    // The media type comes first and uncompressed: that is how an EPUB is recognised.
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
    "OEBPS/content.opf": strToU8(opf),
    "OEBPS/nav.xhtml": strToU8(nav),
  };
  // The book's own stylesheet: the reader must apply it (and the app's CSP must let it).
  files["OEBPS/book.css"] = strToU8("h1 { letter-spacing: 0.25em; }");
  chapters.forEach((c, i) => (files[`OEBPS/${c.file}`] = strToU8(page(c, i))));
  if (o.cover) files["OEBPS/images/cover.png"] = o.cover;
  if (o.protected) files["META-INF/rights.xml"] = strToU8("<rights/>");
  return zipSync(files as Parameters<typeof zipSync>[0]);
}

/** A valid PDF with `pages` pages, each saying its number, and a title and author in its info. */
export function makePdf(pages = 3, info: { title?: string; author?: string } = {}): Uint8Array {
  const objects: string[] = [];
  const kids = Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(" ");
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  for (let i = 0; i < pages; i++) {
    const stream = `BT /F1 28 Tf 72 700 Td (Page ${i + 1} of the test book) Tj ET`;
    objects[4 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`;
    objects[5 + i * 2] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  }
  const infoId = 4 + pages * 2;
  objects[infoId] = `<< /Title (${info.title ?? "A Field Guide to Light"}) /Author (${info.author ?? "Ben Okafor"}) >>`;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return strToU8(out);
}

/** A Word document: a title, a heading and paragraphs, with a title and author in its properties. */
export function makeDocx(o: { title?: string; author?: string; paragraphs?: string[] } = {}): Uint8Array {
  const paragraphs = o.paragraphs ?? [LOREM, LOREM];
  const p = (text: string, style?: string) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
  return zipSync({
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    ),
    "word/document.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p(o.title ?? "Notes from the Seawall", "Title")}${p("Morning", "Heading1")}${paragraphs.map((t) => p(t)).join("")}</w:body></w:document>`,
    ),
    "docProps/core.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(o.title ?? "Notes from the Seawall")}</dc:title><dc:creator>${esc(o.author ?? "Cara Lim")}</dc:creator></cp:coreProperties>`,
    ),
  });
}
