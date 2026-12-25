import { describe, expect, it } from "vitest";
import { placeWords } from "./place-words";

describe("placeWords", () => {
  it("fills an empty box", () => {
    expect(placeWords("", " a red kite ", "")).toEqual({ text: "a red kite", caret: 10 });
  });
  it("adds a space only where one is missing", () => {
    expect(placeWords("Lena", "keeps the light", "").text).toBe("Lena keeps the light");
    expect(placeWords("Lena ", "keeps the light", "").text).toBe("Lena keeps the light");
  });
  it("keeps a new line the creator started", () => {
    expect(placeWords("Lena, 34\n", "Otto, 70", "").text).toBe("Lena, 34\nOtto, 70");
  });
  it("goes in at the cursor and leaves the cursor after the words", () => {
    expect(placeWords("The", "old", "house")).toEqual({ text: "The old house", caret: 7 });
  });
  it("cuts the spoken words at the limit, never the creator's", () => {
    expect(placeWords("abc", "defghi", "xyz", 10).text).toBe("abc de xyz");
    expect(placeWords("abc", "def", "", 3).text).toBe("abc");
  });
});
