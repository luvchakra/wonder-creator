import { describe, expect, it } from "vitest";
import { chunkEnd, pickVoice, wordStart } from "./read-aloud";

describe("chunkEnd", () => {
  it("speaks a short paragraph whole", () => {
    expect(chunkEnd("A short one.", 0)).toBe(12);
  });
  it("speaks a sentence at a time, joining a very short one to the next", () => {
    const text = "Then — no. The boy looked up at the castle and saw the owls circling. It was late.";
    expect(text.slice(0, chunkEnd(text, 0))).toBe("Then — no. The boy looked up at the castle and saw the owls circling. ");
    expect(text.slice(chunkEnd(text, 0), chunkEnd(text, chunkEnd(text, 0)))).toBe("It was late.");
  });
  it("ends a long paragraph's piece at a sentence end", () => {
    const text = `${"Word ".repeat(20).trim()}. ${"More ".repeat(80).trim()}.`;
    const end = chunkEnd(text, 0);
    expect(text.slice(0, end).trim().endsWith(".")).toBe(true);
    expect(end).toBeLessThanOrEqual(260);
  });
  it("falls back to a space when there is no sentence end", () => {
    const text = "word ".repeat(100);
    const end = chunkEnd(text, 0);
    expect(text[end - 1]).toBe(" ");
  });
});

describe("wordStart", () => {
  it("moves back to the start of the word", () => {
    expect(wordStart("hello there", 8)).toBe(6);
    expect(wordStart("hello there", 6)).toBe(6);
    expect(wordStart("hello", 0)).toBe(0);
  });
});

describe("pickVoice", () => {
  const voices = [
    { name: "eSpeak English", lang: "en-US" },
    { name: "Google UK English Female", lang: "en-GB" },
    { name: "Microsoft Aria Online (Natural)", lang: "en-US" },
    { name: "Google Deutsch", lang: "de-DE" },
  ];
  it("prefers the reader's language and region, then a natural voice", () => {
    expect(pickVoice(voices, "en-US")?.name).toBe("Microsoft Aria Online (Natural)");
    expect(pickVoice(voices, "en-GB")?.name).toBe("Google UK English Female");
    expect(pickVoice(voices, "de-DE")?.name).toBe("Google Deutsch");
    expect(pickVoice(voices, "fr-FR")).toBeNull();
  });
});
