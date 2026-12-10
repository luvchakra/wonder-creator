import { describe, expect, it } from "vitest";
import { personName, applyRanking, catalogueWords, cleanQuery, iaFileUrl, mergeResults, parseGutenbergSearch, parseOpenLibrarySearch, parseRef, pickIaFile, plainRank, type FoundBook } from "./find";

const OPDS = `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom">
<entry><id>https://www.gutenberg.org/ebooks/search.opds/?sort_order=downloads</id><title>Sort by popularity</title></entry>
<entry><updated>2026-12-10T16:36:25Z</updated><id>https://www.gutenberg.org/ebooks/2680.opds</id><title>Meditations</title>
<content type="text">Emperor of Rome Marcus Aurelius</content></entry>
<entry><id>https://www.gutenberg.org/ebooks/1342.opds</id><title>Pride &amp; Prejudice <script>x</script></title><content type="text">Jane Austen</content></entry>
<entry><id>https://www.gutenberg.org/ebooks/10471.opds</id><title>Greatest Books</title><content type="text">166 downloads</content></entry>
</feed>`;

const OL = {
  docs: [
    { key: "/works/OL171689W", title: "Stoicism", author_name: ["St. George William Joseph Stock"], ebook_access: "public", ia: ["stoicism00stociala", "../evil"], cover_i: 5708259, first_publish_year: 1908, language: ["eng"] },
    { key: "/works/OL1W", title: "Stoicism", author_name: ["John Sellars"], ebook_access: "printdisabled", ia: ["stoicism0000sell"] },
    { key: "/works/OL2W", title: "No scans", ebook_access: "public", ia: [] },
    { key: "/works/OL3W", title: "Méditations", author_name: ["Marc Aurèle"], ebook_access: "public", ia: ["meditations00marc"], language: ["fre"] },
  ],
};

describe("find a free book", () => {
  it("accepts only the two ref shapes it builds", () => {
    expect(parseRef("gutenberg:2680")).toEqual({ source: "gutenberg", id: "2680" });
    expect(parseRef("ol:OL171689W")).toEqual({ source: "ol", id: "OL171689W" });
    for (const bad of ["gutenberg:12a", "ol:OL1M", "http://evil/x.pdf", "ia:foo", "gutenberg:../1", 5, null]) expect(parseRef(bad)).toBeNull();
  });

  it("tidies the ask and strips file words for the catalogues", () => {
    expect(cleanQuery("  meditations\n pdf  ")).toBe("meditations pdf");
    expect(cleanQuery("a")).toBeNull();
    expect(catalogueWords("meditations free pdf download")).toBe("meditations");
    expect(catalogueWords("pdf")).toBe("pdf");
  });

  it("reads books from Gutenberg's OPDS search, skipping navigation, as plain text", () => {
    const books = parseGutenbergSearch(OPDS);
    expect(books.map((b) => b.ref)).toEqual(["gutenberg:2680", "gutenberg:1342", "gutenberg:10471"]);
    expect(books[2]!.author).toBeNull();
    expect(books[1]!.title).toBe("Pride & Prejudice x");
    expect(books[0]).toMatchObject({ author: "Emperor of Rome Marcus Aurelius", format: "epub", cover: "https://www.gutenberg.org/cache/epub/2680/pg2680.cover.medium.jpg" });
  });

  it("puts surname-first names the right way round", () => {
    expect(personName("Wenley, Robert Mark")).toBe("Robert Mark Wenley");
    expect(personName("Marcus Aurelius, Emperor of Rome")).toBe("Marcus Aurelius, Emperor of Rome");
    expect(personName("Jane Austen")).toBe("Jane Austen");
  });

  it("keeps only Open Library works that are public domain with scans", () => {
    const books = parseOpenLibrarySearch(OL);
    expect(books.map((b) => b.ref)).toEqual(["ol:OL171689W", "ol:OL3W"]);
    expect(books[0]).toMatchObject({ year: 1908, language: "English", cover: "https://covers.openlibrary.org/b/id/5708259-M.jpg", format: "pdf" });
    expect(books[1]).toMatchObject({ language: "French", cover: "https://archive.org/services/img/meditations00marc" });
  });

  it("picks a free file from an Internet Archive item and refuses lending-only items", () => {
    const files = [
      { name: "x_encrypted.pdf", format: "ACS Encrypted PDF", size: "10" },
      { name: "x.epub", format: "EPUB", size: "300" },
      { name: "x.pdf", format: "Text PDF", size: "1000" },
    ];
    expect(pickIaFile({ metadata: {}, files }, 5000)).toMatchObject({ name: "x.pdf", kind: "pdf" });
    expect(pickIaFile({ metadata: {}, files }, 500)).toMatchObject({ name: "x.epub", kind: "epub" });
    expect(pickIaFile({ metadata: { "access-restricted-item": "true" }, files }, 5000)).toBeNull();
    expect(pickIaFile({ metadata: {}, is_dark: true, files }, 5000)).toBeNull();
    expect(pickIaFile({ metadata: {}, files: [{ name: "../x.pdf", format: "Text PDF", size: "1" }] }, 5000)).toBeNull();
    expect(iaFileUrl("abc", "sub dir/x.pdf")).toBe("https://archive.org/download/abc/sub%20dir/x.pdf");
  });

  it("merges sources, keeping Gutenberg's edition of the same book, and ranks", () => {
    const g = parseGutenbergSearch(OPDS);
    const o: FoundBook = { ...g[1]!, ref: "ol:OL9W", source: "ol", format: "pdf", author: "Austen, Jane" };
    const merged = mergeResults([[o], g.slice(0, 2)]);
    expect(merged.map((b) => b.ref)).toEqual(["gutenberg:2680", "gutenberg:1342"]);
    expect(plainRank("pride prejudice austen", merged)[0]!.ref).toBe("gutenberg:1342");
    const ranked = applyRanking(merged, [{ ref: "gutenberg:1342", why: "The <b>full</b> novel" }, { ref: "made:up", why: null }]);
    expect(ranked).toHaveLength(1);
    expect(ranked[0]!.why).toBe("The full novel");
  });
});
