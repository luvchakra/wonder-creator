/**
 * The reader's shared vocabulary (docs/books.md › Reader). Its four papers are a named palette of their own, defined
 * once here: a reading surface is not app chrome, and a book at night shouldn't be brand cream.
 */
export const READER_THEMES = {
  paper: { label: "Paper", bg: "#fbf5ea", ink: "#2b2540", muted: "#7a728c", line: "rgb(43 37 64 / 0.12)", link: "#5b47e0", grain: true, dark: false },
  white: { label: "White", bg: "#ffffff", ink: "#1c1b22", muted: "#6f6c7a", line: "rgb(28 27 34 / 0.12)", link: "#5b47e0", grain: false, dark: false },
  sepia: { label: "Sepia", bg: "#f1e3c8", ink: "#4a3a26", muted: "#8a7558", line: "rgb(74 58 38 / 0.16)", link: "#8a4b1e", grain: true, dark: false },
  night: { label: "Night", bg: "#14131c", ink: "#d9d5e6", muted: "#8d88a3", line: "rgb(217 213 230 / 0.14)", link: "#b3a6ff", grain: false, dark: true },
} as const;
export type ReaderTheme = keyof typeof READER_THEMES;

export const READER_FONTS = {
  book: { label: "Book's own", stack: null },
  serif: { label: "Serif", stack: 'Georgia, "Iowan Old Style", "Palatino Linotype", "Book Antiqua", serif' },
  sans: { label: "Sans", stack: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
} as const;
export type ReaderFont = keyof typeof READER_FONTS;

export interface ReaderPrefs {
  theme: ReaderTheme;
  font: ReaderFont;
  /** Text size in percent of the book's own (80–200). */
  size: number;
  /** A PDF as reflowed text that fills the screen (like a Kindle), or as its original pages. */
  pdf: "text" | "page";
  /** Text views and EPUB: turn pages sideways (like a Kindle), or scroll down through the book. */
  flow: "pages" | "scroll";
}
export const DEFAULT_PREFS: ReaderPrefs = { theme: "paper", font: "book", size: 100, pdf: "text", flow: "pages" };

/** The text sizes offered, in percent. A size saved before these existed shows as the nearest. */
export const TEXT_SIZES = [
  { label: "Small", size: 90 },
  { label: "Medium", size: 100 },
  { label: "Large", size: 120 },
  { label: "Extra large", size: 150 },
] as const;
export const nearestSize = (size: number) => TEXT_SIZES.reduce((a, b) => (Math.abs(b.size - size) < Math.abs(a.size - size) ? b : a)).size;
export const SIZE_MIN = 80;
export const SIZE_MAX = 200;
export const SIZE_STEP = 10;

export function cleanPrefs(raw: unknown): ReaderPrefs {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const size = typeof p.size === "number" && Number.isFinite(p.size) ? Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(p.size / SIZE_STEP) * SIZE_STEP)) : DEFAULT_PREFS.size;
  return { theme: typeof p.theme === "string" && p.theme in READER_THEMES ? (p.theme as ReaderTheme) : DEFAULT_PREFS.theme, font: typeof p.font === "string" && p.font in READER_FONTS ? (p.font as ReaderFont) : DEFAULT_PREFS.font, size, pdf: p.pdf === "page" ? "page" : "text", flow: p.flow === "scroll" ? "scroll" : "pages" };
}

export interface TocItem {
  label: string;
  href: string;
  depth: number;
}

/** Where the reader is: how far through (0–1), a position the same view can return to, and a line for the footer. */
export interface ReaderState {
  progress: number;
  position: string;
  label: string;
}

/** What the shell asks of whichever view is showing the book. */
export interface ReaderHandle {
  prev(): void;
  next(): void;
  goTo(fraction: number): void;
  goToHref?(href: string): void;
  /** Views that slide their own pages: follow a finger `dx` px sideways, then settle on the next (1), previous (-1) or same (0) page. */
  drag?(dx: number): void;
  settle?(dir: 1 | -1 | 0): void;
  /** Views that can read their words aloud. */
  speech?: SpeechControl;
}

/** Reading aloud: start from the first words on the page, pause and carry on, change the speed, stop (back to reading). */
export interface SpeechControl {
  start(rate: number): void;
  pause(): void;
  resume(): void;
  stop(): void;
  setRate(rate: number): void;
}
export type SpeechState = "off" | "playing" | "paused";

export interface ViewProps {
  bytes: Uint8Array;
  /** The saved position (this view's own format) and progress, to open where the creator left off. */
  start: string | null;
  startProgress: number;
  prefs: ReaderPrefs;
  /** Hands the shell the way to turn pages (null when the view goes away). */
  register(handle: ReaderHandle | null): void;
  onState(s: ReaderState): void;
  onToc(toc: TocItem[]): void;
  /** A tap in the middle of the page: show or hide the bars. */
  onTap(): void;
  /** Text selected inside a view the shell can't see into (the EPUB's frames), for Look up. */
  onWord?(text: string): void;
  /** A finger moving on a view the shell can't see into (the EPUB's frames): offsets in px from where it went down. */
  onDrag?(phase: "start" | "move" | "end" | "cancel", dx: number, dy: number, ms: number): void;
  /** Two fingers on the page: pinching out (scale > 1) or in changes the text size when they lift. */
  onPinch?(phase: "start" | "move" | "end", scale: number): void;
  /** Whether the view is reading aloud. */
  onSpeech?(state: SpeechState): void;
  onReady(): void;
  onError(message: string): void;
}

export const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
