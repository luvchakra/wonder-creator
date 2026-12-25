import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Owner, 25 Dec 2026: on a desktop every signed-in page is as wide as the Huddles page, the full width of the studio's
// `main` (docs/ui-redesign/compact-density.md §19). A page's outer column may be narrower only below `lg`.
const STUDIO = path.resolve(__dirname, "../app/(studio)");

/** Not page columns: a centred card, a list inside a page, a sheet of paper, or the preview of the public page. */
const NOT_PAGES = new Set([
  "creations/[id]/preview/page.tsx",
  "creations/[id]/preview/preview-bar.tsx",
  "creations/[id]/context-parts.tsx", "huddles/[id]/room.tsx", "video-books/[id]/print/page.tsx"]);

describe("desktop page width", () => {
  it("no signed-in page narrows its column on a desktop", () => {
    const narrow = readdirSync(STUDIO, { recursive: true, encoding: "utf8" })
      .map((f) => f.split(path.sep).join("/"))
      .filter((f) => f.endsWith(".tsx") && !NOT_PAGES.has(f))
      .flatMap((f) =>
        [...readFileSync(path.join(STUDIO, f), "utf8").matchAll(/"([^"\n]*\bmx-auto\b[^"\n]*)"/g)]
          .map((m) => m[1]!)
          .filter((c) => /(^|\s)max-w-(xl|[2-6]xl)(\s|$)/.test(c) && !/\blg:max-w-/.test(c))
          .map((c) => `${f}: ${c}`),
      );
    expect(narrow).toEqual([]);
  });
});
