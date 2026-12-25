import { describe, expect, it } from "vitest";
import { scriptAsBook } from "./to-book";

const scene = (visual: string, extra = {}) => ({ visual, onScreenText: "", voiceover: "", sound: "", ...extra });

describe("a trending script as a reference book", () => {
  it("keeps the script's own words, scene by scene, and leaves empty lines out", () => {
    const start = scriptAsBook("reel", { title: "Tea in ten", hook: "Steam fills the frame", scenes: [scene("A kettle", { voiceover: "Wait for it." }), scene("A cup", { onScreenText: "Done", sound: "Soft bell" })] });
    expect(start).toEqual({
      title: "Tea in ten",
      kind: "reel",
      durationS: 30,
      story: "Hook: Steam fills the frame\n\nScene 1: A kettle\nVoice: “Wait for it.”\n\nScene 2: A cup\nOn screen: “Done”\nSound: Soft bell",
    });
  });

  it("makes the YouTube script a wide video of a minute", () => {
    expect(scriptAsBook("video", { title: "T", hook: "", scenes: [scene("A field")] })).toMatchObject({ kind: "video", durationS: 60, story: "Scene 1: A field" });
  });
});
