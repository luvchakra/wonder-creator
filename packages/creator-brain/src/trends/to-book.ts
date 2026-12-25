import type { Db } from "@wonder/db";
import type { ReelScript } from "./scripts";

/** Starting values for a reference book (docs/video-books.md › From a trending script). Nothing is saved until the creator says so. */
export interface BookStart {
  title: string;
  story: string;
  kind: "reel" | "video";
  durationS: number;
}

/** A script written from what's trending, laid out as the story of a reference book: scene by scene, in the script's own words. */
export function scriptAsBook(kind: string, script: Pick<ReelScript, "title" | "hook" | "scenes">): BookStart {
  const scenes = script.scenes.map((s, i) =>
    [`Scene ${i + 1}: ${s.visual}`, s.onScreenText && `On screen: “${s.onScreenText}”`, s.voiceover && `Voice: “${s.voiceover}”`, s.sound && `Sound: ${s.sound}`].filter(Boolean).join("\n"),
  );
  return {
    title: script.title,
    story: [script.hook && `Hook: ${script.hook}`, ...scenes].filter(Boolean).join("\n\n"),
    ...(kind === "video" ? { kind: "video", durationS: 60 } : { kind: "reel", durationS: 30 }),
  };
}

/** Read through the creator's own RLS client: someone else's script, or none, is null. */
export async function trendScriptAsBook(db: Db, outputId: string): Promise<BookStart | null> {
  const { data } = await db.from("trend_outputs").select("kind, script").eq("id", outputId).maybeSingle();
  return data?.script ? scriptAsBook(data.kind, data.script as unknown as ReelScript) : null;
}
