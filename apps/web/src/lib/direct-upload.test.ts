import { describe, expect, it } from "vitest";
import { DIRECT_UPLOAD_OVER, splitForUpload } from "./direct-upload";

const MB = 1024 * 1024;
const f = (size: number) => ({ size });

describe("splitForUpload", () => {
  it("sends a big file straight to storage and a small one in the request", () => {
    expect(splitForUpload([f(10 * MB), f(MB)])).toEqual({ big: [f(10 * MB)], small: [f(MB)] });
  });
  it("never lets several small files add up to more than one request may carry", () => {
    const { small, big } = splitForUpload([f(2 * MB), f(2 * MB), f(2 * MB), f(MB)]);
    expect(small.reduce((n, x) => n + x.size, 0)).toBeLessThanOrEqual(DIRECT_UPLOAD_OVER);
    expect(small.length + big.length).toBe(4);
  });
});
