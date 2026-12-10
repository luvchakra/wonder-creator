import { describe, expect, it } from "vitest";
import { lookupWord, parseEntries } from "./dictionary";

describe("Look up a word", () => {
  it("takes one word, without the punctuation around it", () => {
    expect(lookupWord("  “Tawny,” ")).toBe("tawny");
    expect(lookupWord("couldn’t")).toBe("couldn't");
    expect(lookupWord("good-bye")).toBe("good-bye");
    expect(lookupWord("two words")).toBeNull();
    expect(lookupWord("1999")).toBeNull();
    expect(lookupWord("")).toBeNull();
    expect(lookupWord("a".repeat(41))).toBeNull();
  });

  it("keeps a few senses as plain text, the first of each part of speech first, and names the source", () => {
    const api = [
      {
        word: "tawny",
        phonetics: [{ text: "" }, { text: "/ˈtɔːni/" }],
        meanings: [
          { partOfSpeech: "noun", definitions: [{ definition: "A light brown colour." }, { definition: "A port wine." }] },
          { partOfSpeech: "adjective", definitions: [{ definition: "Of a  light brown\ncolour.", example: "a tawny owl" }] },
        ],
      },
    ];
    expect(parseEntries(api, "tawny")).toEqual({
      word: "tawny",
      phonetic: "/ˈtɔːni/",
      senses: [
        { partOfSpeech: "noun", definition: "A light brown colour.", example: null },
        { partOfSpeech: "adjective", definition: "Of a light brown colour.", example: "a tawny owl" },
        { partOfSpeech: "noun", definition: "A port wine.", example: null },
      ],
      source: { name: "Wiktionary", url: "https://en.wiktionary.org/wiki/tawny" },
    });
    expect(parseEntries({ title: "No Definitions Found" }, "zzz")).toBeNull();
    expect(parseEntries([{ meanings: [] }], "zzz")).toBeNull();
  });
});
