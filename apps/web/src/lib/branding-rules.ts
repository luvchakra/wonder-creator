import { DEFAULT_APP_NAME, DEFAULT_TAGLINE } from "@wonder/ui/app-name";
import { z } from "zod";

/**
 * Platform admin › Branding (docs/branding.md): what can be set, and how four chosen colours become the whole palette.
 * Browser-safe, so the form previews exactly what the server will do. Whatever is chosen, words stay readable: tones used
 * for text are darkened until they reach WCAG AA, and a background or text colour that can't is refused.
 */

export const DEFAULTS = {
  name: DEFAULT_APP_NAME,
  shortName: "Wonder",
  tagline: DEFAULT_TAGLINE,
  description: "Bring what you have. Discover what it can become. Ideas become real.",
  mainColor: "#6d5bf5",
  highlightColor: "#f472b6",
  backgroundColor: "#fef7f0",
  textColor: "#1e1b4b",
} as const;
export type BrandField = keyof typeof DEFAULTS;
export const BRAND_FIELDS = Object.keys(DEFAULTS) as BrandField[];
/** Null: not set, so the built-in value is used. */
export type BrandValues = Record<BrandField, string | null>;
export type BrandColors = Pick<BrandValues, "mainColor" | "highlightColor" | "backgroundColor" | "textColor">;

export interface BrandLogo {
  version: string;
  width: number;
  height: number;
}
export interface BrandIcon {
  version: string;
}
export const brandFile = (name: string) => `/brand-files/${name}.png`;

/* ---------------------------------------------------------------- colour */

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** `t` of `b` in `a`: 0 is all a, 1 is all b. */
export const mix = (a: string, b: string, t: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return hex(x.map((v, i) => v + (y[i]! - v) * t) as Rgb);
};
function luminance(color: string): number {
  const [r, g, b] = rgb(color).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** `color`, moved toward `dark` only as far as it takes to be readable on every one of `surfaces`. */
function readable(color: string, surfaces: string[], ratio = 4.5, dark = "#000000"): string {
  for (let t = 0; t <= 1; t += 0.04) {
    const c = mix(color, dark, t);
    if (surfaces.every((s) => contrast(c, s) >= ratio)) return c;
  }
  return dark;
}

const WHITE = "#ffffff";

/** Why these colours can't be used together, or null. */
export function colorProblem(c: BrandColors): { field: "backgroundColor" | "textColor"; message: string } | null {
  const bg = c.backgroundColor ?? DEFAULTS.backgroundColor;
  const text = c.textColor ?? DEFAULTS.textColor;
  if (luminance(bg) < 0.75) return { field: "backgroundColor", message: "The page background needs to be a light colour: the app's cards are white and its words are dark." };
  if (contrast(text, bg) < 7 || contrast(text, WHITE) < 7) return { field: "textColor", message: "The text colour needs to be darker to be easy to read on the background." };
  return null;
}

/** The design tokens (packages/ui/src/brand/tokens.css) that the chosen colours change. Nothing chosen: none. */
export function brandTokens(c: BrandColors): Record<string, string> {
  const out: Record<string, string> = {};
  const bg = c.backgroundColor ?? DEFAULTS.backgroundColor;
  if (c.mainColor) {
    const accent = readable(c.mainColor, [WHITE]);
    const soft = mix(WHITE, c.mainColor, 0.13);
    const ink = readable(mix(accent, "#000000", 0.12), [WHITE, bg, soft]);
    Object.assign(out, {
      "--color-accent": accent,
      "--color-accent-ink": ink,
      "--color-accent-soft": soft,
      "--color-accent-softer": mix(WHITE, c.mainColor, 0.06),
      "--color-indigo": accent,
      "--color-purple": c.mainColor,
      "--color-lavender": mix(WHITE, c.mainColor, 0.65),
      "--color-border": mix("#ebe7ee", c.mainColor, 0.07),
      "--color-border-soft": mix("#f2eff4", c.mainColor, 0.05),
      "--gradient-primary": `linear-gradient(90deg, ${accent} 0%, ${ink} 55%, ${accent} 100%)`,
      "--shadow-glow": `0 10px 28px -10px ${accent}8c`,
    });
  }
  if (c.highlightColor) out["--color-pink"] = c.highlightColor;
  if (c.mainColor || c.highlightColor) {
    // A new main colour with no highlight of its own fades into a lighter self: the built-in pink may not suit it.
    const from = c.mainColor ?? DEFAULTS.mainColor;
    const to = c.highlightColor ?? mix(from, WHITE, 0.35);
    out["--brand-gradient"] = `linear-gradient(100deg, ${from} 0%, ${mix(from, to, 0.35)} 45%, ${to} 100%)`;
  }
  if (c.backgroundColor)
    Object.assign(out, {
      "--color-background": bg,
      "--color-cream": bg,
      "--color-surface-muted": mix(WHITE, bg, 0.85),
      "--gradient-card": `linear-gradient(180deg, ${mix(WHITE, bg, 0.3)} 0%, ${bg} 100%)`,
    });
  if (c.textColor)
    Object.assign(out, {
      "--color-ink": c.textColor,
      "--color-ink-muted": readable(mix(c.textColor, WHITE, 0.18), [WHITE, bg], 7, c.textColor),
      "--color-ink-subtle": readable(mix(c.textColor, WHITE, 0.32), [WHITE, bg], 4.5, c.textColor),
    });
  return out;
}

/** The same as a stylesheet. Every value was made here from checked hex colours, so nothing in it can be anyone's words. */
export function brandCss(c: BrandColors): string {
  const tokens = Object.entries(brandTokens(c));
  return tokens.length ? `:root{${tokens.map(([k, v]) => `${k}:${v}`).join(";")}}` : "";
}

/** Emails can't read tokens, so theirs are written out (mail-layout.ts). The defaults are the ones emails always had. */
export function mailColors(c: BrandColors) {
  const t = brandTokens(c);
  return {
    ink: t["--color-ink"] ?? "#1E1B4B",
    body: t["--color-ink-muted"] ?? "#4A4668",
    quiet: t["--color-ink-subtle"] ?? "#6B6785",
    main: t["--color-accent-ink"] ?? "#5B47E0",
    line: t["--color-border"] ?? "#E7E1F2",
    background: t["--color-background"] ?? "#FBF5EE",
  };
}
export type MailColors = ReturnType<typeof mailColors>;

/* ---------------------------------------------------------------- what may be saved */

/** One line of ordinary words: no control characters, nothing that could be read as markup. */
const words = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((s) => s.replace(/ {2,}/g, " "))
    .pipe(
      z
        .string()
        .max(max, `${label} can be up to ${max} characters.`)
        .regex(/^[^\p{C}\p{Zl}\p{Zp}<>"\\]*$/u, `${label} can't contain line breaks, quotation marks, backslashes or < and >.`)
        .refine((s) => !s || s.length >= min, `${label} needs at least ${min} characters.`),
    );
const color = z.string().trim().toLowerCase().regex(/^(#[0-9a-f]{6})?$/, "Colours look like #6d5bf5.");
/** Empty, or the same as the built-in value: not set. */
const orDefault = <T extends z.ZodType<string>>(field: BrandField, s: T) => z.union([z.null(), s]).transform((v) => (!v || v === DEFAULTS[field] ? null : v));

export const brandInput = z
  .object({
    name: orDefault("name", words("The name", 2, 40)),
    shortName: orDefault("shortName", words("The short name", 2, 12)),
    tagline: orDefault("tagline", words("The tagline", 2, 60)),
    description: orDefault("description", words("The description", 10, 200)),
    mainColor: orDefault("mainColor", color),
    highlightColor: orDefault("highlightColor", color),
    backgroundColor: orDefault("backgroundColor", color),
    textColor: orDefault("textColor", color),
  })
  .strict();

/** Under a home-screen icon there is room for about twelve characters. */
export function shortNameFor(name: string | null, shortName: string | null): string {
  if (shortName) return shortName;
  if (!name) return DEFAULTS.shortName;
  return name.length <= 12 ? name : name.split(" ")[0]!.slice(0, 12);
}
