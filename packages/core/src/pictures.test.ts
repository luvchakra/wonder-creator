import { describe, expect, it } from "vitest";
import { pictureSize, smallPicture } from "./pictures";

const LINK = "/api/v1/media/11111111-2222-4333-8444-555555555555?e=20800&s=abc_DEF-123";

describe("smallPicture", () => {
  it("asks a media link for the size", () => {
    expect(smallPicture(LINK, 240)).toBe(`${LINK}&w=240`);
  });
  it("leaves everything else alone", () => {
    for (const src of ["https://images.example.com/a.jpg?e=1&s=2", "/brand/wash.webp", "blob:abc", "", null, undefined]) expect(smallPicture(src, 640)).toBe(src);
    expect(smallPicture(`${LINK}&w=240`, 640)).toBe(`${LINK}&w=240`); // never asked twice
  });
});

describe("pictureSize", () => {
  it("takes only the sizes we make", () => {
    expect(pictureSize(null)).toBeNull();
    expect(pictureSize("640")).toBe(640);
    for (const w of ["", "0", "641", "0640", "99999", "640.0", "-240", "abc"]) expect(pictureSize(w)).toBeUndefined();
  });
});
