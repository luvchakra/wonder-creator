import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { brandCss, brandInput, brandTokens, colorProblem, contrast, DEFAULTS, mailColors, shortNameFor, type BrandColors } from "./branding-rules";
import { DEFAULT_MAIL_BRAND } from "./mail-layout";

const none: BrandColors = { mainColor: null, highlightColor: null, backgroundColor: null, textColor: null };
const empty = { name: "", shortName: "", tagline: "", description: "", mainColor: "", highlightColor: "", backgroundColor: "", textColor: "" };

describe("branding", () => {
  it("changes nothing until something is chosen", () => {
    expect(brandCss(none)).toBe("");
    expect(mailColors(none)).toEqual(DEFAULT_MAIL_BRAND.colors);
    expect(Object.values(brandInput.parse(empty)).every((v) => v === null)).toBe(true);
    // Typing the built-in values in is the same as leaving them empty.
    expect(Object.values(brandInput.parse(DEFAULTS)).every((v) => v === null)).toBe(true);
  });

  it("starts from the same colours as the design tokens", () => {
    const css = readFileSync(join(import.meta.dirname, "../../../../packages/ui/src/brand/tokens.css"), "utf8");
    for (const [token, value] of [["accent", DEFAULTS.mainColor], ["pink", DEFAULTS.highlightColor], ["background", DEFAULTS.backgroundColor], ["cream", DEFAULTS.backgroundColor], ["ink", DEFAULTS.textColor]]) expect(css).toContain(`--color-${token}: ${value};`);
    // Only tokens that exist are overridden.
    for (const t of Object.keys(brandTokens({ mainColor: "#0a7d4f", highlightColor: "#ff8800", backgroundColor: "#eef7ff", textColor: "#102030" }))) expect(css).toContain(`${t}:`);
  });

  it("keeps words readable whatever main colour is chosen, on white and on the page", () => {
    for (const mainColor of ["#ffee00", "#00ff88", "#ffffff", "#000000", "#ff0000", "#7fc8ff"])
      for (const backgroundColor of [null, "#e6f0e0"]) {
        const t = brandTokens({ ...none, mainColor, backgroundColor });
        expect(contrast(t["--color-accent"]!, "#ffffff"), mainColor).toBeGreaterThanOrEqual(4.5);
        for (const on of ["#ffffff", backgroundColor ?? DEFAULTS.backgroundColor, t["--color-accent-soft"]!]) expect(contrast(t["--color-accent-ink"]!, on), `${mainColor} on ${on}`).toBeGreaterThanOrEqual(4.5);
      }
    const t = brandTokens({ ...none, textColor: "#303030" });
    for (const ink of ["--color-ink", "--color-ink-muted", "--color-ink-subtle"]) expect(contrast(t[ink]!, "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it("refuses colours nobody could read", () => {
    expect(colorProblem(none)).toBeNull();
    expect(colorProblem({ ...none, backgroundColor: "#101010" })?.field).toBe("backgroundColor");
    expect(colorProblem({ ...none, textColor: "#999999" })?.field).toBe("textColor");
  });

  it("takes one line of ordinary words, and only real colours", () => {
    expect(brandInput.parse({ ...empty, name: "  Wonder   Works & Co  " }).name).toBe("Wonder Works & Co");
    for (const name of ["a", "x".repeat(41), "A\nB", "<b>x</b>", 'A"B', "A\\B"]) expect(brandInput.safeParse({ ...empty, name }).success, name).toBe(false);
    for (const mainColor of ["red", "#fff", "#12345g", "#123456;}body{display:none"]) expect(brandInput.safeParse({ ...empty, mainColor }).success, mainColor).toBe(false);
    expect(brandInput.safeParse({ ...empty, other: "x" }).success).toBe(false);
  });

  it("finds a short name that fits under an icon", () => {
    expect(shortNameFor(null, null)).toBe("Wonder");
    expect(shortNameFor("Muse", null)).toBe("Muse");
    expect(shortNameFor("Marvellous Makers Studio", null)).toBe("Marvellous");
    expect(shortNameFor("Marvellous Makers", "Makers")).toBe("Makers");
  });
});

/**
 * A new screen that writes the app's name straight into its words would keep the old one after a rename. Interface text
 * says <AppName />, or goes through `useBrandText` / `brandText` (a call to `rename`), as docs/branding.md describes.
 */
describe("the app's name", () => {
  const src = join(import.meta.dirname, "..");
  it("is never written straight onto a page", () => {
    const files = ["app", "components"].flatMap((d) => (readdirSync(join(src, d), { recursive: true }) as string[]).filter((f) => /(?<!\.test)\.tsx?$/.test(f)).map((f) => join(src, d, f)));
    expect(files.length).toBeGreaterThan(300);
    const bare: string[] = [];
    for (const f of files) {
      // Notes to ourselves don't count, and neither do words that are renamed where they are shown.
      const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "").replace(/rename\(\s*(["`'])(?:(?!\1)[\s\S])*\1\s*\)/g, "");
      if (code.includes(DEFAULTS.name)) bare.push(f.slice(src.length + 1));
    }
    // WHAT is a list of our own sentences, renamed on display.
    expect(bare).toEqual(["app/(studio)/sources/[id]/manage-source.tsx"]);
  });
});
