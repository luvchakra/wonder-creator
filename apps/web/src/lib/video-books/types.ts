import type { BookItemWords, DirectionOption, SoundSketch } from "@wonder/creator-studio/video-book";

/** What the reference-book pages receive (docs/video-books.md). Client-safe. */
export interface BookMedia {
  id: string;
  kind: "image" | "audio" | "video";
  status: "making" | "ready" | "failed";
  src: string | null;
  thumb: string | null;
  name: string;
  notes: string;
  /** Made here, rather than the creator's own file. */
  generated: boolean;
  createdAt: string;
}
export interface BookCard extends BookItemWords {
  needs: string;
  options: DirectionOption[];
  sketch: SoundSketch | null;
  notes: string;
  link: string;
  masterId: string | null;
  media: BookMedia[];
}
export interface VideoBook {
  id: string;
  kind: string;
  title: string;
  story: string;
  look: string;
  lookNotes: string;
  language: string;
  durationS: number;
  aspect: string;
  write: { status: "idle" | "writing" | "done" | "failed"; error: string | null };
  items: BookCard[];
  /** Newest first. */
  cuts: BookMedia[];
}
export interface BookSummary {
  id: string;
  kind: string;
  title: string;
  durationS: number;
  writing: boolean;
  cover: string | null;
  updatedAt: string;
}

/** The picture a card follows: the starred one, else the first. */
export function masterOf(card: Pick<BookCard, "masterId" | "media">): BookMedia | null {
  const pics = card.media.filter((m) => m.kind === "image" && m.status === "ready");
  return pics.find((m) => m.id === card.masterId) ?? pics[0] ?? null;
}
/** A card counts as referenced once the creator gave it anything to follow. */
export const hasReference = (c: BookCard) => c.media.some((m) => m.status === "ready") || !!c.link || !!c.choice;
