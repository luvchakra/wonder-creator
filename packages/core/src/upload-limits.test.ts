import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_BYTES, SIZE_LIMITS, STORAGE_MAX_BYTES, tooBig } from "./upload-limits";

const MB = 1024 * 1024;

describe("upload limits", () => {
  it("never promise more than live storage takes", () => {
    for (const max of Object.values(SIZE_LIMITS)) expect(max).toBeLessThanOrEqual(STORAGE_MAX_BYTES);
    expect(MAX_UPLOAD_BYTES).toBe(50 * MB);
  });
  it("says why a chosen file is too big, and what to do about a video", () => {
    expect(tooBig({ type: "video/mp4", size: 50 * MB })).toBeNull();
    expect(tooBig({ type: "video/mp4", size: 50 * MB + 1 })).toBe("Videos can be up to 50 MB. This one is 51 MB. Trim it, or save a smaller copy.");
    expect(tooBig({ type: "image/jpeg", size: 21 * MB })).toMatch(/^Photos can be up to 20 MB/);
    expect(tooBig({ type: "", size: 21 * MB })).toBeNull();
    expect(tooBig({ type: "", size: 60 * MB })).toMatch(/^Files can be up to 50 MB/);
  });
});
