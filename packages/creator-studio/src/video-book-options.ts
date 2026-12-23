/**
 * Teasers & videos (docs/video-books.md): what a reference book holds, and the ready prompts it gives. Modelled on the
 * owner's own teaser board: characters, locations, props, shot frames, voices and sounds, each a card with a number, its
 * references, notes, directions to choose between and a prompt to copy into any image, voice, sound or video tool.
 * Client-safe: no database access here.
 */

export const VIDEO_KINDS = [
  { key: "teaser", label: "Teaser", hint: "About a minute, leaves a question", seconds: 60, aspect: "2.39:1" },
  { key: "trailer", label: "Trailer", hint: "Two minutes of the bigger story", seconds: 120, aspect: "2.39:1" },
  { key: "short_film", label: "Short film", hint: "A whole story, start to end", seconds: 300, aspect: "16:9" },
  { key: "music_video", label: "Music video", hint: "Pictures for a song", seconds: 180, aspect: "16:9" },
  { key: "reel", label: "Reel or Short", hint: "Upright, half a minute", seconds: 30, aspect: "9:16" },
  { key: "ad", label: "Ad or promo", hint: "For a product, book or event", seconds: 30, aspect: "16:9" },
  { key: "explainer", label: "Explainer", hint: "Teach or show something", seconds: 90, aspect: "16:9" },
  { key: "video", label: "Any other video", hint: "Set it up your way", seconds: 120, aspect: "16:9" },
] as const;
export type VideoKind = (typeof VIDEO_KINDS)[number]["key"];
export const videoKind = (k: string) => VIDEO_KINDS.find((x) => x.key === k) ?? VIDEO_KINDS[VIDEO_KINDS.length - 1]!;

export const VIDEO_ASPECTS = ["2.39:1", "16:9", "9:16", "4:5", "1:1"] as const;
export type VideoAspect = (typeof VIDEO_ASPECTS)[number];
export const ASPECT_LABEL: Record<VideoAspect, string> = { "2.39:1": "Cinema wide (2.39:1)", "16:9": "Wide (16:9)", "9:16": "Upright (9:16)", "4:5": "Portrait (4:5)", "1:1": "Square (1:1)" };

export const VIDEO_LOOKS = [
  { key: "film", label: "Real, like a film", real: true, words: "Photorealistic cinematic film still, natural film grain, motivated practical lighting, deep shadows with detail, realistic materials and wear, true-to-life colour" },
  { key: "documentary", label: "Documentary", real: true, words: "Photorealistic documentary photograph, available light, handheld and unposed, honest colour, natural texture" },
  { key: "animation_3d", label: "3D animation", real: false, words: "Polished 3D animated film still, expressive stylised shapes, soft global illumination, rich colour, tactile materials" },
  { key: "animation_2d", label: "2D animation", real: false, words: "Hand-drawn 2D animation still, clean confident line, flat colour with soft painted shading, painted background" },
  { key: "anime", label: "Anime", real: false, words: "Anime film still, crisp line art, cel shading, detailed painted background, dramatic light" },
  { key: "painted", label: "Painted", real: false, words: "Watercolour and gouache illustration, visible brushwork, paper texture, gentle light" },
] as const;
export type VideoLook = (typeof VIDEO_LOOKS)[number]["key"];
export const videoLook = (k: string) => VIDEO_LOOKS.find((x) => x.key === k) ?? VIDEO_LOOKS[0]!;

export const BOOK_SECTIONS = ["character", "location", "prop", "shot", "voice", "sound"] as const;
export type BookSection = (typeof BOOK_SECTIONS)[number];

export interface SectionInfo {
  /** Card numbers: C1, L1, P1, SH1, V1, S1. */
  code: string;
  one: string;
  many: string;
  lead: string;
  needs: string;
  media: "image" | "audio";
  namePlaceholder: string;
  metaPlaceholder: string;
  aboutLabel: string;
  descriptionLabel: string;
}

export const SECTION: Record<BookSection, SectionInfo> = {
  character: {
    code: "C", one: "Character", many: "Characters", media: "image",
    lead: "Faces keep a video consistent. Star the picture to follow as the master.",
    needs: "A clear front photo, a three-quarter view, a side profile, the full back and one full-body shot.",
    namePlaceholder: "e.g. Lena Hart", metaPlaceholder: "e.g. 34 · lead · lighthouse keeper", aboutLabel: "Who they are and where they appear", descriptionLabel: "How they look: face, hair, build, clothes",
  },
  location: {
    code: "L", one: "Location", many: "Locations", media: "image",
    lead: "Real places, or pictures with the right mood: the light, the materials, the time of day.",
    needs: "Two or three pictures of the place, or of the mood.",
    namePlaceholder: "e.g. The harbour café", metaPlaceholder: "e.g. Early morning, fog outside", aboutLabel: "What happens here", descriptionLabel: "How it looks: place, light, materials, time of day",
  },
  prop: {
    code: "P", one: "Prop", many: "Props", media: "image",
    lead: "Things the camera looks at closely.",
    needs: "A photo of the real thing, or a sketch.",
    namePlaceholder: "e.g. The brass key", metaPlaceholder: "e.g. Seen once, close up", aboutLabel: "Why it matters", descriptionLabel: "How it looks: material, size, wear",
  },
  shot: {
    code: "SH", one: "Shot", many: "Shots", media: "image",
    lead: "The first frame of every shot, in order. This is the picture a video tool sets moving.",
    needs: "The first frame, and an end frame if the shot must finish a certain way.",
    namePlaceholder: "e.g. Lena opens the door", metaPlaceholder: "e.g. Close up, slow push in", aboutLabel: "What happens in the shot", descriptionLabel: "The first frame: who is where, framing, light",
  },
  voice: {
    code: "V", one: "Voice", many: "Voices", media: "audio",
    lead: "Everyone who speaks, and exactly what they say.",
    needs: "A recording of the lines, or a clip with the right voice.",
    namePlaceholder: "e.g. Lena, or Narrator", metaPlaceholder: "e.g. Off screen", aboutLabel: "When they speak", descriptionLabel: "How the voice sounds: age, tone, accent, pace",
  },
  sound: {
    code: "S", one: "Sound", many: "Sound and music", media: "audio",
    lead: "Every sound cue in order, and the music.",
    needs: "A clip of the sound, or one with the right feel.",
    namePlaceholder: "e.g. Foghorn in the distance", metaPlaceholder: "e.g. 0:12, as the door opens", aboutLabel: "What it does", descriptionLabel: "How it sounds: instruments, speed, mood, length",
  },
};

export const SOUND_SKETCHES = ["boom", "tick", "type", "rain", "water", "hit", "drum", "horn"] as const;
export type SoundSketch = (typeof SOUND_SKETCHES)[number];

export interface DirectionOption {
  name: string;
  hint: string;
}

/** The words of a card, as prompts need them. */
export interface BookItemWords {
  id: string;
  section: BookSection;
  name: string;
  meta: string;
  about: string;
  description: string;
  lines: string[];
  choice: string;
  seconds: number | null;
  uses: string[];
}
export interface BookWords {
  kind: string;
  title: string;
  look: string;
  lookNotes: string;
  language: string;
  aspect: string;
}

export const VIDEO_BOOK_PROMPT_VERSION = "video-book-v1";

const sentence = (s: string) => {
  const t = s.trim();
  return !t ? "" : /[.!?…"”।]$/.test(t) ? t : `${t}.`;
};
const join = (parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

/** The people, places and things in a shot, in card order. */
export function usedItems<T extends { id: string; section: BookSection }>(uses: readonly string[], items: readonly T[]): T[] {
  const set = new Set(uses);
  return items.filter((i) => set.has(i.id) && (i.section === "character" || i.section === "location" || i.section === "prop"));
}

/**
 * A card's prompt, ready for an image, voice or sound tool. Built from what is on the card and the book's look, so it is
 * always there (with or without CreativeMind) and changes as the card does.
 */
export function itemPrompt(book: BookWords, item: BookItemWords, all: readonly BookItemWords[] = []): string {
  const look = videoLook(book.look);
  const style = join([sentence(look.words), sentence(book.lookNotes)]);
  const subject = join([sentence(item.meta ? `${item.name} (${item.meta})` : item.name), sentence(item.description || item.about)]);
  const clean = "No text, no watermark, no logo.";
  switch (item.section) {
    case "character":
      return join([
        subject,
        "Character reference sheet on one image, five views of the same person side by side: front, three-quarter, side profile, full back from head to toe, and full body front. Neutral mid-grey studio background, soft key light from the left with gentle fill.",
        look.real ? "Natural skin texture, no makeup look." : null,
        "The same face, hairstyle, clothing and proportions in every view.",
        style,
        clean,
      ]);
    case "location":
      return join([subject, `Wide establishing frame, ${book.aspect}, no people.`, style, clean]);
    case "prop":
      return join([subject, "Close insert, shallow depth of field, single soft key light, dark neutral background, true scale and real wear.", style, "No text other than what is described, no watermark."]);
    case "shot": {
      const used = usedItems(item.uses, all);
      return join([
        `First frame of a shot, ${book.aspect}.`,
        sentence(item.name),
        sentence(item.description || item.about),
        item.meta ? `Camera: ${sentence(item.meta)}` : null,
        ...used.map((u) => sentence(`${SECTION[u.section].one} ${u.name}: ${(u.description || u.meta || u.about || "as in the reference").slice(0, 400)}`)),
        style,
        clean,
      ]);
    }
    case "voice":
      return join([
        `Voice: ${sentence(item.name)}`,
        sentence(item.description || item.about || item.meta),
        item.choice ? `Direction: ${sentence(item.choice)}` : null,
        book.language ? `Language: ${sentence(book.language)}` : null,
        "Clean, close recording with no music.",
        item.lines.length ? `Lines: ${item.lines.map((l) => `"${l}"`).join(" / ")}` : null,
      ]);
    case "sound":
      return join([sentence(item.name), sentence(item.description || item.about), item.choice ? `Direction: ${sentence(item.choice)}` : null, item.meta ? `Used at: ${sentence(item.meta)}` : null, "Original sound, no voices unless described."]);
  }
}

/** A shot's second prompt: what moves, for a video tool that starts from the frame. */
export function motionPrompt(book: BookWords, item: BookItemWords, all: readonly BookItemWords[] = []): string {
  const people = usedItems(item.uses, all).filter((u) => u.section === "character");
  return join([
    `Starting from this frame${item.seconds ? `, ${item.seconds} seconds` : ""}, ${book.aspect}.`,
    sentence(item.about || item.description || item.name),
    item.meta ? `Camera: ${sentence(item.meta)}` : null,
    people.length ? `Keep ${people.map((p) => p.name).join(", ")} exactly as in the frame.` : null,
    sentence(book.lookNotes),
    "One continuous take, no cuts, no text on screen.",
  ]);
}

/** Card numbers by id: C1, C2 … S3, from each section's order. */
export function cardNumbers(items: ReadonlyArray<{ id: string; section: BookSection }>): Map<string, string> {
  const n: Partial<Record<BookSection, number>> = {};
  return new Map(items.map((i) => [i.id, `${SECTION[i.section].code}${(n[i.section] = (n[i.section] ?? 0) + 1)}`]));
}

/** "Lena Hart, 34, a lighthouse keeper" → a name and the line under it. One character per line; blanks and repeats dropped. */
export function parseCharacters(raw: string): Array<{ name: string; meta: string }> {
  const seen = new Set<string>();
  const out: Array<{ name: string; meta: string }> = [];
  for (const row of raw.split("\n")) {
    const m = /^\s*(?:[-*•]\s+)?([^,:–—]+?)\s*(?:[,:–—]\s*(.*))?$/.exec(row);
    const name = m?.[1]?.trim().slice(0, 120);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, meta: (m?.[2] ?? "").trim().slice(0, 160) });
  }
  return out.slice(0, 20);
}

/** "1 min", "1 min 30 s", "45 s"; a shot of two and a half seconds is "2.5 s". */
export function lengthLabel(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = m ? Math.round(seconds % 60) : Math.round(seconds * 10) / 10;
  return [m ? `${m} min` : "", s ? `${s} s` : ""].filter(Boolean).join(" ") || "0 s";
}
