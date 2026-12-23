import { describe, expect, it } from "vitest";
import { cardNumbers, itemPrompt, lengthLabel, motionPrompt, parseCharacters, usedItems, type BookItemWords, type BookWords } from "./video-book-options";

const book: BookWords = { kind: "teaser", title: "The Lamp", look: "film", lookNotes: "Cold blue nights", language: "Hindi", aspect: "2.39:1" };
const card = (c: Partial<BookItemWords> & Pick<BookItemWords, "id" | "section" | "name">): BookItemWords => ({ meta: "", about: "", description: "", lines: [], choice: "", seconds: null, uses: [], ...c });
const lena = card({ id: "a", section: "character", name: "Lena", meta: "34", description: "Grey coat, short dark hair" });
const room = card({ id: "b", section: "location", name: "Lamp room", description: "Brass and glass" });
const shot = card({ id: "c", section: "shot", name: "Lena climbs", about: "She climbs the stair", description: "Lena at the foot of the stair", meta: "Slow push in", seconds: 4, uses: ["b", "a", "gone"] });

describe("prompts", () => {
  it("asks for the same person from every side, in the book's look", () => {
    const p = itemPrompt(book, lena);
    expect(p).toContain("Lena (34). Grey coat, short dark hair.");
    expect(p).toContain("five views of the same person");
    expect(p).toContain("Cold blue nights.");
    expect(itemPrompt({ ...book, look: "anime" }, lena)).not.toContain("Natural skin texture");
  });
  it("carries who and what is in a shot into its prompt, and what moves into the second one", () => {
    const p = itemPrompt(book, shot, [lena, room, shot]);
    expect(p).toContain("Character Lena: Grey coat, short dark hair.");
    expect(p).toContain("Location Lamp room: Brass and glass.");
    expect(p).toContain("2.39:1");
    const m = motionPrompt(book, shot, [lena, room, shot]);
    expect(m).toContain("4 seconds");
    expect(m).toContain("She climbs the stair.");
    expect(m).toContain("Keep Lena exactly as in the frame.");
  });
  it("gives a voice its lines, direction and language", () => {
    const p = itemPrompt(book, card({ id: "v", section: "voice", name: "Lena", lines: ["Who lit it?"], choice: "Whispered" }));
    expect(p).toContain('Lines: "Who lit it?"');
    expect(p).toContain("Direction: Whispered.");
    expect(p).toContain("Language: Hindi.");
  });
  it("has a prompt even for a card that is only a name", () => {
    for (const section of ["character", "location", "prop", "shot", "voice", "sound"] as const) expect(itemPrompt(book, card({ id: "x", section, name: "Key" }))).toContain("Key");
  });
});

describe("cards", () => {
  it("numbers each section on its own", () => {
    expect([...cardNumbers([lena, room, { id: "d", section: "character" }, shot]).values()]).toEqual(["C1", "L1", "C2", "SH1"]);
  });
  it("only counts people, places and things that still exist", () => {
    expect(usedItems(shot.uses, [lena, room, shot]).map((i) => i.id)).toEqual(["a", "b"]);
  });
  it("reads a cast list, one on each line", () => {
    expect(parseCharacters("Lena, 34, keeps the lighthouse\n\n- Otto: her neighbour\nlena\nThe Captain")).toEqual([
      { name: "Lena", meta: "34, keeps the lighthouse" },
      { name: "Otto", meta: "her neighbour" },
      { name: "The Captain", meta: "" },
    ]);
  });
  it("says a length plainly", () => {
    expect([2.5, 45, 60, 90].map(lengthLabel)).toEqual(["2.5 s", "45 s", "1 min", "1 min 30 s"]);
  });
});
