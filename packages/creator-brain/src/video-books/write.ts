import { isDomainError, log } from "@wonder/core";
import { fenceUntrusted, UNTRUSTED_POLICY } from "@wonder/core/server";
import { SECTION, SOUND_SKETCHES, videoKind, videoLook, type BookSection, type DirectionOption } from "@wonder/creator-studio/video-book";
import { z } from "zod";
import type { CreativeModelProvider } from "../providers/types";

/**
 * Teasers & videos (docs/video-books.md › From a story): one structured call turns the creator's story into the cards of
 * a reference book. The model only proposes; `planDraft` decides what may be added, and never changes a word the
 * creator wrote.
 */

/** Clipped, never rejected: one wordy card must not throw away the whole book (see trends/scripts.ts). */
const text = (n: number, describe: string) =>
  z
    .string()
    .trim()
    .overwrite((s) => s.slice(0, n))
    .describe(`${describe} Under ${n} characters.`);
const upTo = <T extends z.ZodType>(item: T, n: number, describe: string) =>
  z
    .array(item)
    .overwrite((a) => a.slice(0, n))
    .describe(describe);

const card = {
  name: text(120, "A short name."),
  about: text(500, "One or two sentences: who or what this is and where it is used."),
};
const visual = {
  ...card,
  description: text(1500, "Exactly how it looks, in concrete visual words a picture tool can follow."),
  needs: text(300, "Which reference pictures would help most."),
};
const directions = upTo(z.object({ name: text(80, "A direction."), hint: text(120, "What it would feel like.") }), 3, "Three clearly different directions to choose between.");

export const VideoBookDraftSchema = z.object({
  characters: upTo(z.object({ ...visual, meta: text(120, "Age, role, place: '34 · lead · lighthouse keeper'.") }), 16, "Everyone seen, most important first."),
  locations: upTo(z.object({ ...visual, meta: text(120, "Time and light: 'Early morning, fog outside'.") }), 16, "Every place, in order of appearance."),
  props: upTo(z.object({ ...visual, meta: text(120, "How it is seen; may be empty.") }), 12, "Things the camera looks at closely."),
  shots: upTo(
    z.object({
      ...card,
      about: text(500, "What happens in the shot, start to end."),
      description: text(1000, "The first frame as a still: who is where, framing, light."),
      meta: text(120, "Framing and camera move."),
      seconds: z.number().describe("How long the shot lasts, in seconds."),
      uses: upTo(text(120, "A name."), 8, "The exact names of the characters, locations and props in this shot."),
    }),
    40,
    "Every shot in order. Their lengths add up to the length of the video.",
  ),
  voices: upTo(
    z.object({
      ...card,
      description: text(600, "Age, tone, accent, pace, distance from the microphone."),
      lines: upTo(text(300, "One line exactly as spoken."), 12, "Every line this voice says, in order."),
      options: directions,
    }),
    12,
    "Everyone who speaks, narrator included. Empty if nobody does.",
  ),
  sounds: upTo(
    z.object({
      ...card,
      description: text(600, "Instruments or source, speed, mood, length."),
      meta: text(120, "When it is heard: '0:12, as the door opens'."),
      options: directions,
      sketch: z.enum(["none", ...SOUND_SKETCHES]).describe("The closest simple placeholder: boom, ticking, typing, rain, water, impact hits, drums, horn; none if nothing fits."),
    }),
    16,
    "Every sound cue in order. The last one is the overall music.",
  ),
});
export type VideoBookDraft = z.infer<typeof VideoBookDraftSchema>;

export const VIDEO_BOOK_SYSTEM = `You are Wonder Creator's film production designer. A creator gives you the story of a short video. You prepare its reference book: the list of everything that must be designed before it can be made, as cards.

- Characters: everyone seen. Describe face, age, hair, build and each outfit so precisely that two pictures made from your words show the same person.
- Locations: every place, with materials, light and time of day.
- Props: only things the camera looks at closely.
- Shots: the whole video as a shot list in order, beginning to end, lengths adding up to the length asked for. Each shot is one continuous take. Describe the first frame as a still picture, and separately what happens. Name the characters, locations and props in it exactly as on their own cards.
- Voices: everyone who speaks, with their exact lines. Keep lines the creator wrote word for word, in their language.
- Sounds: every cue in order, then the overall music, described by feel, tempo and instruments.

Rules:
- Stay with the creator's story: their characters, names, plot and tone. Fill gaps with choices that serve it; never replace what they decided.
- When cards already exist, use those names exactly and complete them.
- Characters are original. Never describe one as looking like a real, named person. Never name a song or artist to imitate. No logos or brands unless the creator's own.
- Keep pictures restrained: suggest violence, never gore; nothing sexual; children are always safe and fully clothed.
- Plain words in the creator's language; visual descriptions in English, because picture tools follow it best.

${UNTRUSTED_POLICY}`;

export interface VideoBookBrief {
  kind: string;
  title: string;
  story: string;
  look: string;
  lookNotes: string;
  language: string;
  durationS: number;
  aspect: string;
}
/** A card already in the book, as far as the writer needs to know it. */
export interface ExistingCard {
  id: string;
  section: BookSection;
  name: string;
  meta: string;
  about: string;
  description: string;
  needs: string;
}

export function videoBookPrompt(book: VideoBookBrief, existing: readonly ExistingCard[]): string {
  const have = existing.map((c) => `- ${SECTION[c.section].one}: ${c.name}${c.meta ? ` (${c.meta})` : ""}${c.description ? `: ${c.description.slice(0, 300)}` : ""}`).join("\n");
  return [
    `Format: ${videoKind(book.kind).label}, ${book.durationS} seconds, ${book.aspect}. Look: ${videoLook(book.look).label}.`,
    book.language ? "The spoken language is given below." : "Spoken language: the language of the story.",
    fenceUntrusted("title, look and language", [`Title: ${book.title}`, book.lookNotes ? `Look: ${book.lookNotes}` : "", book.language ? `Language: ${book.language}` : ""].filter(Boolean).join("\n"), 800),
    fenceUntrusted("the story", book.story || book.title, 20_000),
    have ? `Cards already in the book:\n${fenceUntrusted("existing cards", have, 12_000)}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** One structured call; an unusable reply is asked for once more. */
export async function writeVideoBook(provider: CreativeModelProvider, book: VideoBookBrief, existing: readonly ExistingCard[]): Promise<VideoBookDraft> {
  const ask = () =>
    provider.structured({
      task: "video_book",
      system: VIDEO_BOOK_SYSTEM,
      messages: [{ role: "user", content: videoBookPrompt(book, existing) }],
      schema: VideoBookDraftSchema,
      schemaName: "video_book",
      hints: { title: book.title },
    });
  try {
    return (await ask()).value;
  } catch (e) {
    if (!isDomainError(e) || e.code !== "provider_failed") throw e;
    log("warn", "video_books.write_retry", { code: e.code });
    return (await ask()).value;
  }
}

export interface NewCard {
  section: BookSection;
  position: number;
  name: string;
  meta: string;
  about: string;
  description: string;
  needs: string;
  lines: string[];
  options: DirectionOption[];
  seconds: number | null;
  sketch: string | null;
  /** Names, resolved to ids once the other cards are saved. */
  usesNames: string[];
}
export interface DraftPlan {
  insert: NewCard[];
  /** Blank fields to complete on cards the creator already made. */
  fill: Array<{ id: string; patch: Partial<Pick<ExistingCard, "meta" | "about" | "description" | "needs">> }>;
}

export const nameKey = (s: string) => s.normalize("NFKC").trim().toLowerCase();

/**
 * What a draft may change. The creator's own cards keep every word: only their blank fields are completed. New cards go
 * only into sections that are still empty — except on the first writing, when a cast the creator listed may still be
 * missing people. So writing again never brings back a card that was deleted from a section in use.
 */
export function planDraft(existing: readonly ExistingCard[], draft: VideoBookDraft): DraftPlan {
  const blank = { meta: "", needs: "", lines: [] as string[], options: [] as DirectionOption[], seconds: null, sketch: null, usesNames: [] as string[] };
  const cards: Array<Omit<NewCard, "position">> = [
    ...draft.characters.map((c) => ({ ...blank, section: "character" as const, ...c })),
    ...draft.locations.map((c) => ({ ...blank, section: "location" as const, ...c })),
    ...draft.props.map((c) => ({ ...blank, section: "prop" as const, ...c })),
    ...draft.shots.map(({ uses, seconds, ...c }) => ({ ...blank, section: "shot" as const, ...c, seconds: seconds > 0 ? Math.min(600, Math.round(seconds * 100) / 100) || null : null, usesNames: uses })),
    ...draft.voices.map((c) => ({ ...blank, section: "voice" as const, ...c })),
    ...draft.sounds.map(({ sketch, ...c }) => ({ ...blank, section: "sound" as const, ...c, sketch: sketch === "none" ? null : sketch })),
  ];
  const used = new Set(existing.map((c) => c.section));
  const castOnly = used.size === 1 && used.has("character");
  const byName = new Map(existing.map((c) => [`${c.section}:${nameKey(c.name)}`, c]));
  const count = new Map<BookSection, number>();
  for (const c of existing) count.set(c.section, (count.get(c.section) ?? 0) + 1);

  const plan: DraftPlan = { insert: [], fill: [] };
  const added = new Set<string>();
  for (const c of cards) {
    if (!c.name) continue;
    const key = `${c.section}:${nameKey(c.name)}`;
    const mine = byName.get(key);
    if (mine) {
      const patch: DraftPlan["fill"][number]["patch"] = {};
      for (const f of ["meta", "about", "description", "needs"] as const) if (!mine[f].trim() && c[f]) patch[f] = c[f];
      if (Object.keys(patch).length && !plan.fill.some((f) => f.id === mine.id)) plan.fill.push({ id: mine.id, patch });
      continue;
    }
    if (used.has(c.section) && !(castOnly && c.section === "character")) continue;
    // Two shots may share a name; two characters may not.
    if (c.section !== "shot" && added.has(key)) continue;
    added.add(key);
    const position = count.get(c.section) ?? 0;
    count.set(c.section, position + 1);
    plan.insert.push({ ...c, position });
  }
  return plan;
}
