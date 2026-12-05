import { fenceUntrusted, UNTRUSTED_POLICY } from "@wonder/core/server";
import { z } from "zod";
import type { CreativeModelProvider } from "../providers/types";
import type { TrendItem } from "./types";

/**
 * Learning how the trending videos are made, then writing new ones in that way (docs/trend-kit.md › Scripts). One
 * structured call returns the shared style (hook, pacing, visuals, on-screen text, voice, music, sound) and four
 * scripts: three Reels and one YouTube video with two thumbnail ideas. The trends are fenced as untrusted material;
 * their words, footage, music and people are never copied — only the way they are made.
 */

/** Each scene is one generated clip: the first is 8 seconds, every later one extends the video by 7. */
export const FIRST_CLIP_S = 8;
export const EXTEND_CLIP_S = 7;
export const REEL_SCENES = 4; // ≈ 29 s
export const VIDEO_SCENES = 9; // ≈ 64 s

export const clipSeconds = (scenes: number) => (scenes <= 0 ? 0 : FIRST_CLIP_S + EXTEND_CLIP_S * (scenes - 1));

export const TREND_PROMPT_VERSION = "trend-kit-v1";

const line = (n: number) => z.string().trim().max(n);

export const SceneSchema = z.object({
  visual: line(400).describe("What the camera shows in this clip: subject, setting, framing, camera movement, light."),
  onScreenText: line(120).describe("The words shown on screen, short; empty if none."),
  voiceover: line(300).describe("Exactly what the voice says in this clip; empty if no voice."),
  sound: line(200).describe("Music and sound effects under this clip."),
});
export type TrendScene = z.infer<typeof SceneSchema>;

const ScriptFields = {
  title: line(100),
  hook: line(200).describe("The first two seconds: what stops the scroll."),
  scenes: z.array(SceneSchema).min(1).max(12),
  caption: line(2200).describe("The post caption, ready to paste."),
  hashtags: z.array(line(60)).max(30).describe("Hashtags without the # sign."),
  tags: z.array(line(60)).max(30).describe("Search keywords / YouTube tags."),
};

export const ReelScriptSchema = z.object(ScriptFields);
export const VideoScriptSchema = z.object({
  ...ScriptFields,
  description: line(5000).describe("The YouTube description, ready to paste, with a short summary and chapters."),
  thumbnails: z
    .array(z.object({ concept: line(300).describe("What the thumbnail shows."), text: line(40).describe("Up to five bold words on the thumbnail; empty if none.") }))
    .min(2)
    .max(2),
});

export const TrendStyleSchema = z.object({
  summary: line(400).describe("In two sentences: what the trending videos on this topic have in common."),
  hook: line(300),
  pacing: line(300).describe("Cut rhythm, shot length, energy curve."),
  visuals: line(300).describe("Framing, camera, light, colour, setting."),
  onScreenText: line(300).describe("How on-screen text is used: size, placement, timing."),
  voice: line(300).describe("Narration: who speaks, tone, speed, language."),
  music: line(300).describe("Music feel: genre, tempo, mood — described, never a named song."),
  soundEffects: line(300),
  captionStyle: line(300),
});
export type TrendStyle = z.infer<typeof TrendStyleSchema>;

export const TrendKitSchema = z.object({
  style: TrendStyleSchema,
  reels: z.array(ReelScriptSchema).min(3).max(3),
  video: VideoScriptSchema,
});
export type TrendKit = z.infer<typeof TrendKitSchema>;
export type ReelScript = z.infer<typeof ReelScriptSchema>;
export type VideoScript = z.infer<typeof VideoScriptSchema>;

export const TREND_KIT_SYSTEM = `You are Wonder Creator's short-form video producer. A creator gave a topic. You are shown the videos trending on that topic on YouTube and Instagram (titles, descriptions, tags, lengths, views).

1. Study HOW they are made: the hook, pacing and cut rhythm, framing and camera, on-screen text, narration voice, music feel and sound effects, captions and hashtags. Write that down as the style.
2. Write three NEW Reels (vertical 9:16, exactly ${REEL_SCENES} scenes each: the first scene is ${FIRST_CLIP_S} seconds and each later one ${EXTEND_CLIP_S} seconds, about ${clipSeconds(REEL_SCENES)} seconds in all) and one NEW YouTube video (horizontal 16:9, exactly ${VIDEO_SCENES} scenes, the same timing, about ${clipSeconds(VIDEO_SCENES)} seconds), made the same way.
3. Each scene is filmed by a video model from your words alone, with its sound: describe concrete visuals, put spoken words in "voiceover" exactly as said, and describe the music and sound effects in "sound".
4. For the YouTube video, also write a description and two different thumbnail ideas (a strong image and up to five bold words).

Rules:
- Original work only. Never copy a trending video's title, script, footage, music, voice or people. Learn the way they are made, not what they say.
- Music is described by feel (genre, tempo, mood, instruments); never name a song or an artist to imitate. No real people, celebrities, brands or logos.
- No misleading claims, no fake statistics, no medical, financial or legal promises. Keep it safe for all audiences.
- Each of the three Reels takes a different angle on the topic. The first Reel is the strongest.
- Write in the language of the topic. Hashtags without the # sign.

${UNTRUSTED_POLICY}`;

/** The user message: the topic, then the trends as fenced untrusted material. */
export function trendKitPrompt(topic: string, items: TrendItem[]): string {
  const lines = items.map((i, n) =>
    [
      `${n + 1}. [${i.platform} ${i.format}] ${i.title}`,
      i.views !== null ? `views: ${i.views}` : null,
      i.durationS !== null ? `length: ${i.durationS}s` : null,
      i.tags.length ? `tags: ${i.tags.join(", ")}` : null,
      i.description ? `description: ${i.description}` : null,
    ]
      .filter(Boolean)
      .join("\n   "),
  );
  return `Topic: ${topic.slice(0, 120)}\n\nTrending videos on this topic (${items.length}):\n${fenceUntrusted("trending videos", lines.join("\n\n"), 16_000)}`;
}

/** The exact clip counts the renderer expects: extra scenes are dropped, hashtags lose any "#". */
export function normalizeKit(kit: TrendKit): TrendKit {
  const tidy = <T extends ReelScript>(s: T, scenes: number): T => ({
    ...s,
    scenes: s.scenes.slice(0, scenes),
    hashtags: [...new Set(s.hashtags.map((h) => h.replace(/^#+/, "").replace(/\s+/g, "")).filter(Boolean))],
    tags: [...new Set(s.tags.map((t) => t.trim()).filter(Boolean))],
  });
  return { style: kit.style, reels: kit.reels.slice(0, 3).map((r) => tidy(r, REEL_SCENES)), video: tidy(kit.video, VIDEO_SCENES) };
}

export async function writeTrendKit(provider: CreativeModelProvider, topic: string, items: TrendItem[]): Promise<{ kit: TrendKit; model: string; provider: string }> {
  const out = await provider.structured({
    task: "trend_scripts",
    system: TREND_KIT_SYSTEM,
    messages: [{ role: "user", content: trendKitPrompt(topic, items) }],
    schema: TrendKitSchema,
    schemaName: "trend_kit",
    hints: { title: topic, keywords: topic.split(/\s+/).filter(Boolean).slice(0, 5) },
  });
  return { kit: normalizeKit(out.value), model: out.model, provider: out.provider };
}

/**
 * The words for one clip. The first clip sets the scene; each later one continues the same video. The style rides
 * along every time so the look and sound stay the same; on-screen words and speech are quoted exactly.
 */
export function clipPrompt(opts: { style: TrendStyle; scene: TrendScene; index: number; total: number; vertical: boolean }): string {
  const { style, scene, index, total, vertical } = opts;
  const parts = [
    index === 0
      ? `${vertical ? "Vertical 9:16 short-form social video" : "Horizontal 16:9 YouTube video"}, opening clip (${FIRST_CLIP_S} seconds) of ${total}.`
      : `Continue the same video seamlessly for ${EXTEND_CLIP_S} more seconds (clip ${index + 1} of ${total}); same look, same voice, same music.`,
    `Scene: ${scene.visual}`,
    scene.onScreenText ? `Large, legible on-screen text: "${scene.onScreenText}".` : null,
    scene.voiceover ? `Voiceover says: "${scene.voiceover}" (${style.voice}).` : null,
    `Sound: ${scene.sound || style.music}. Music feel: ${style.music}. ${style.soundEffects ? `Sound effects: ${style.soundEffects}.` : ""}`,
    `Pacing: ${style.pacing}. Visual style: ${style.visuals}.`,
    "Original footage. No real people's likeness, no celebrities, no logos or brands, no copyrighted music.",
  ];
  return parts.filter(Boolean).join("\n").slice(0, 3000);
}

/** The prompt for one YouTube thumbnail. */
export function thumbnailPrompt(opts: { topic: string; title: string; concept: string; text: string; style: TrendStyle }): string {
  return [
    `A YouTube thumbnail (16:9) for a video titled "${opts.title}" about ${opts.topic}.`,
    `It shows: ${opts.concept}`,
    opts.text ? `Bold, high-contrast headline text on the image, exactly: "${opts.text}".` : "No text on the image.",
    `Visual style: ${opts.style.visuals}. One clear focal subject, strong contrast, readable at small sizes.`,
    "Original image. No real people's likeness, no celebrities, no logos or brands.",
  ].join("\n");
}

export const THUMBNAIL_SYSTEM = "You make eye-catching, original YouTube thumbnails. Follow the description closely. Never reproduce real people, logos or existing artwork.";
