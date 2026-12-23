import { fenceUntrusted, UNTRUSTED_POLICY } from "@wonder/core/server";
import type { BookSection, VideoAspect } from "@wonder/creator-studio/video-book";
import type { AspectRatio, ImageProvider, ImageReference } from "../images/types";

/** Making a card's picture (docs/video-books.md › Pictures): the card's own prompt, with the master references of what is in it. */

export const VIDEO_BOOK_PICTURE_SYSTEM = `You make reference pictures for a creator's video: character sheets, places, props and first frames of shots. Follow the description closely. When reference pictures are attached, keep the same faces, clothes, places and objects. The people are original characters: never reproduce a real public figure, a logo or existing artwork. Nothing gory, nothing sexual; children are always safe and fully clothed.

${UNTRUSTED_POLICY}`;

/** The nearest shape the picture model offers. A character sheet is always wide, for its five views. */
export function pictureAspect(section: BookSection, aspect: VideoAspect | string): AspectRatio {
  if (section === "character") return "16:9";
  if (section === "prop") return "3:2";
  return aspect === "9:16" || aspect === "4:5" || aspect === "1:1" ? aspect : "16:9";
}

export async function makeBookPicture(provider: ImageProvider, opts: { model: string; section: BookSection; aspect: string; prompt: string; references: Array<{ label: string; image: ImageReference }> }) {
  const prompt = [
    "Make this picture:",
    fenceUntrusted("the card", opts.prompt, 6000),
    opts.references.length ? `Attached references, in order:\n${fenceUntrusted("reference names", opts.references.map((r, i) => `${i + 1}. ${r.label}`).join("\n"), 1200)}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
  return provider.generate({ model: opts.model, system: VIDEO_BOOK_PICTURE_SYSTEM, prompt, aspectRatio: pictureAspect(opts.section, opts.aspect), references: opts.references.map((r) => r.image) });
}
